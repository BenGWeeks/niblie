import { createHash } from "node:crypto";
import { z } from "zod";
import {
  cameraEntity,
  homeAssistantRequest,
  type homeAssistantConnection,
} from "./home-assistant";
import { cameraKinds, type CameraKind } from "./camera-events";

type Connection = Awaited<ReturnType<typeof homeAssistantConnection>>;
const sensor = /^binary_sensor\.[a-z0-9_]{1,220}$/;
const metadata = z.object({
  sensors: z.array(z.string().max(255)).max(400),
  motionSensors: z.array(z.string().max(255)).max(400).default([]),
  recorded: z.boolean(),
  streaming: z.boolean().default(false),
  latest: z.union([z.string().max(255), z.number(), z.null()]),
  activity: z.array(z.string().max(100)).max(10),
  category: z.string().max(50).nullish(),
  status: z.string().max(50).nullish(),
});
export type ReportedMotion = { kinds: CameraKind[]; at: number };
export type CameraSource = {
  sensors: string[];
  motionSensors: string[];
  recorded: boolean;
  streaming: boolean;
  event?: { key: string; at: number; kind: CameraKind };
};
export function sensorKind(id: string): CameraKind | undefined {
  if (!sensor.test(id)) return;
  const name = id
    .slice("binary_sensor.".length)
    .replace(/_\d+$/, "")
    .replace(/_(occupancy|detected|detection)$/, "");
  const tag = name.split("_").at(-1);
  if (["person", "people"].includes(tag ?? "")) return "person";
  if (
    ["vehicle", "car", "truck", "bus", "bicycle", "motorcycle"].includes(
      tag ?? "",
    )
  )
    return "vehicle";
  if (
    [
      "animal",
      "pet",
      "cat",
      "dog",
      "cow",
      "horse",
      "sheep",
      "goat",
      "bird",
    ].includes(tag ?? "")
  )
    return "animal";
  if (tag === "motion") return "motion";
}
export function parseCameraSource(value: unknown): CameraSource {
  const data = metadata.parse(value);
  const motionSensors = data.motionSensors.filter(
    (id) => sensor.test(id) && data.sensors.includes(id),
  );
  const sensors = [
    ...new Set(
      data.sensors.filter((id) => sensorKind(id) || motionSensors.includes(id)),
    ),
  ].slice(0, 32);
  const at = data.activity.length === 1 ? Date.parse(data.activity[0]) : NaN;
  // A Ring live-view request can create an on-demand recording. Only
  // accept completed motion events with a matching, unambiguous timestamp.
  const category = data.category;
  const kind: CameraKind | undefined =
    category === "motion"
      ? "motion"
      : category === "person" || category === "vehicle" || category === "animal"
        ? category
        : undefined;
  const event =
    data.latest && Number.isFinite(at) && kind && data.status === "ready"
      ? {
          kind,
          key: createHash("sha256")
            .update(String(data.latest))
            .digest("hex")
            .slice(0, 32),
          at,
        }
      : undefined;
  return {
    sensors,
    motionSensors,
    recorded: data.recorded || !!data.latest,
    streaming: data.streaming && !data.recorded && !data.latest,
    event,
  };
}

export function currentReplay(
  source: CameraSource,
  after: Date | null,
  now = Date.now(),
) {
  const event = source.event;
  if (
    !source.recorded ||
    !event ||
    !after ||
    event.at <= +after ||
    event.at > now ||
    now - event.at > 10 * 60_000
  )
    return;
  return event;
}

// Query only entities associated with this camera's registered HA device. Room
// names, neighbouring devices and temporary camera URLs are never bindings.
export async function cameraSource(
  connection: Connection,
  entity: string,
  signal?: AbortSignal,
) {
  const id = cameraEntity.parse(entity);
  const template = `{% set cam = '${id}' %}{% set dev = device_id(cam) %}{% set ids = device_entities(dev) if dev else [] %}{% set actions = expand(ids)|selectattr('entity_id','search','^sensor[.].*_last_activity$')|list %}{% set log = actions[0].entity_id if actions|length == 1 else none %}{{ {'sensors': ids|select('match','^binary_sensor[.]')|list, 'motionSensors': expand(ids)|selectattr('entity_id','match','^binary_sensor[.]')|selectattr('attributes.device_class','defined')|selectattr('attributes.device_class','eq','motion')|map(attribute='entity_id')|list, 'streaming': (state_attr(cam,'supported_features')|int(0)|bitwise_and(2)) == 2, 'recorded': ('last_video_id' in states[cam].attributes if has_value(cam) else false), 'latest': state_attr(cam,'last_video_id'), 'activity':actions|map(attribute='state')|list,'category':state_attr(log,'category') if log else none,'status':state_attr(log,'recording_status') if log else none} | to_json }}`;
  const res = await homeAssistantRequest(
    connection,
    "/api/template",
    signal,
    template,
  );
  return parseCameraSource(JSON.parse(await res.text()));
}

// Consider transitions in the capture window. An already parked car must not
// produce another vehicle alert for every batch of frames.
export function motionDuring(
  sensors: string[],
  rows: unknown,
  start: number,
  end: number,
  motionSensors: string[] = [],
): ReportedMotion | undefined {
  if (
    !Array.isArray(rows) ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start > end ||
    end - start > 45_000
  )
    return;
  const hits = new Map<CameraKind, number>();
  const allowed = new Set(sensors);
  for (const group of rows) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (
        !item ||
        item.state !== "on" ||
        typeof item.entity_id !== "string" ||
        !allowed.has(item.entity_id)
      )
        continue;
      const kind =
        sensorKind(item.entity_id) ??
        (motionSensors.includes(item.entity_id) ? "motion" : undefined);
      const at = Date.parse(item.last_changed);
      if (!kind || !Number.isFinite(at) || at < start || at >= end) continue;
      if (!hits.has(kind)) hits.set(kind, at);
    }
  }
  if (hits.size > 1) hits.delete("motion");
  const kinds = cameraKinds.filter((kind) => hits.has(kind));
  if (kinds.length) return { kinds, at: Math.min(...hits.values()) };
}
export async function cameraMotion(
  connection: Connection,
  entity: string,
  start: number,
  end: number,
  signal: AbortSignal,
) {
  if (
    start < Date.now() - 60_000 ||
    end > Date.now() + 2000 ||
    end <= start ||
    end - start > 45_000
  )
    return;
  const limited = AbortSignal.any([signal, AbortSignal.timeout(3800)]);
  const { sensors, motionSensors } = await cameraSource(
    connection,
    entity,
    limited,
  );
  if (!sensors.length) return;
  const query = new URLSearchParams({
    filter_entity_id: sensors.join(","),
    end_time: new Date(end).toISOString(),
    no_attributes: "1",
    skip_initial_state: "1",
  });
  const res = await homeAssistantRequest(
    connection,
    "/api/history/period/" +
      encodeURIComponent(new Date(start).toISOString()) +
      "?" +
      query,
    limited,
  );
  return motionDuring(sensors, await res.json(), start, end, motionSensors);
}
