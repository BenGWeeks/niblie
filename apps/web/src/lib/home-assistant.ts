import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { HttpError } from "./http-error";
import { db } from "./db";
import { homeAssistantConnections } from "./schema";
export const cameraEntity = z.string().regex(/^camera\.[a-z0-9_]{1,200}$/);
export function homeAssistantUrl(value: string) {
  if (!URL.canParse(value))
    throw new HttpError(400, "Enter a valid Home Assistant URL.");
  const u = new URL(value);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/"
  )
    throw new HttpError(
      400,
      "Enter the Home Assistant origin, without credentials or an extra path.",
    );
  if (
    [
      "169.254.169.254",
      "169.254.170.2",
      "metadata.google.internal",
      "0.0.0.0",
    ].includes(u.hostname)
  )
    throw new HttpError(400, "Invalid Home Assistant host.");
  return u.origin;
}
function key(householdId: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new HttpError(
      503,
      "Configure a persistent server secret before connecting Home Assistant.",
    );
  return Buffer.from(
    hkdfSync("sha256", secret, householdId, "niblie-home-assistant-v1", 32),
  );
}
export function encryptHomeAssistantToken(token: string, householdId: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(householdId), iv);
  cipher.setAAD(Buffer.from(householdId));
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}
export function decryptHomeAssistantToken(value: string, householdId: string) {
  const [version, iv, tag, body] = value.split(":");
  if (version !== "v1" || !iv || !tag || !body)
    throw new HttpError(503, "Reconnect Home Assistant in Household settings.");
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key(householdId),
      Buffer.from(iv, "base64"),
    );
    decipher.setAAD(Buffer.from(householdId));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new HttpError(503, "Reconnect Home Assistant in Household settings.");
  }
}
export async function homeAssistantRequest(
  connection: { url: string; token: string },
  path: string,
  signal?: AbortSignal,
  template?: string,
) {
  try {
    const r = await fetch(new URL(path, homeAssistantUrl(connection.url)), {
      method: template ? "POST" : "GET",
      body: template ? JSON.stringify({ template }) : undefined,
      headers: {
        Authorization: `Bearer ${connection.token}`,
        ...(template ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    });
    if (r.status === 401 || r.status === 403)
      throw new HttpError(
        502,
        "Home Assistant rejected the token or this camera's permissions. Check the connection in Household settings.",
      );
    if (!r.ok)
      throw new HttpError(
        502,
        "Home Assistant could not provide the requested camera data.",
      );
    return r;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(
      503,
      "Could not reach Home Assistant. Check its URL and network connection.",
    );
  }
}
export async function homeAssistantConnection(householdId: string) {
  const [saved] = await db
    .select()
    .from(homeAssistantConnections)
    .where(eq(homeAssistantConnections.householdId, householdId));
  if (!saved)
    throw new HttpError(
      409,
      "Connect Home Assistant in Household settings first.",
    );
  return {
    url: saved.url,
    token: decryptHomeAssistantToken(saved.encryptedToken, householdId),
    updatedAt: saved.updatedAt,
  };
}
const statesInput = z
  .array(
    z.object({
      entity_id: z.string(),
      state: z.string(),
      last_reported: z.string().nullish(),
      last_updated: z.string().nullish(),
      attributes: z.record(z.string(), z.unknown()),
    }),
  )
  .max(50000);
type Connection = { url: string; token: string };
type Entity = z.infer<typeof statesInput>[number];

async function getStates(connection: Connection) {
  const response = await homeAssistantRequest(connection, "/api/states");
  return statesInput.parse(await response.json());
}

export async function homeAssistantCameras(connection: Connection) {
  return listCameras(await getStates(connection));
}

function listCameras(states: Entity[]) {
  return states
    .filter((s) => cameraEntity.safeParse(s.entity_id).success)
    .map((s) => ({
      entityId: s.entity_id,
      recordedPreview: "last_video_id" in s.attributes,
      name:
        typeof s.attributes.friendly_name === "string"
          ? s.attributes.friendly_name
          : s.entity_id,
      state: s.state,
      location:
        typeof s.attributes.area_name === "string"
          ? s.attributes.area_name
          : "",
    }));
}

// Only link a single percentage sensor registered on the same physical device.
// The template is constant. Do not interpolate camera names or input from a user.
const directoryTemplate = `{%- set ns = namespace(cameras={}, batteries={}) -%}
{%- for camera in states.camera -%}
  {%- set entity = camera.entity_id -%}
  {%- set ns.cameras = dict(ns.cameras, **{entity: area_name(entity)}) -%}
  {%- set device = device_id(entity) -%}
  {%- if device -%}
    {%- set batteries = device_entities(device)
      | select('match', '^sensor[.]')
      | select('is_state_attr', 'device_class', 'battery')
      | select('is_state_attr', 'unit_of_measurement', '%')
      | list -%}
    {%- if batteries | count == 1 -%}
      {%- set ns.batteries = dict(ns.batteries, **{entity: batteries[0]}) -%}
    {%- endif -%}
  {%- endif -%}
{%- endfor -%}
{{ {"areas": areas() | map("area_name") | list, "cameras": ns.cameras, "batteries": ns.batteries} | to_json }}`;

function batteryReading(sensor?: Entity) {
  if (
    !sensor?.entity_id.startsWith("sensor.") ||
    sensor.attributes.device_class !== "battery" ||
    sensor.attributes.unit_of_measurement !== "%"
  )
    return;
  const value = sensor.state.trim();
  const percent = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  const timestamp = Date.parse(
    sensor.last_reported ?? sensor.last_updated ?? "",
  );
  if (
    !Number.isFinite(percent) ||
    percent > 100 ||
    !Number.isFinite(timestamp)
  ) {
    return { percent: null, reportedAt: null };
  }
  return { percent, reportedAt: new Date(timestamp).toISOString() };
}

export async function cameraDirectory(connection: Connection) {
  const states = await getStates(connection);
  const cameras = listCameras(states);
  try {
    const response = await homeAssistantRequest(
      connection,
      "/api/template",
      AbortSignal.timeout(5000),
      directoryTemplate,
    );
    const result = z
      .object({
        areas: z.array(z.string().nullable()),
        cameras: z.record(z.string(), z.string().nullable()),
        batteries: z.record(z.string(), z.string()).default({}),
      })
      .parse(await response.json());
    const areas = [
      ...new Set(
        result.areas.filter((s): s is string => !!s && s.length <= 100),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const sensors = new Map(
      states
        .filter((s) => s.attributes.device_class === "battery")
        .map((s) => [s.entity_id, s]),
    );
    return {
      areas,
      cameras: cameras.map((c) => ({
        ...c,
        location: result.cameras[c.entityId]?.slice(0, 100) || c.location,
        battery: batteryReading(sensors.get(result.batteries[c.entityId])),
      })),
    };
  } catch {
    return {
      areas: [...new Set(cameras.map((c) => c.location).filter(Boolean))],
      cameras,
    };
  }
}
