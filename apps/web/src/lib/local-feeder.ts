import { open } from "node:fs/promises";
import { constants } from "node:fs";
import {
  signedPortion,
  trialCommand,
  trialOpen,
  validTrial,
  type Trial,
} from "../../../../services/plaf103-link/trial-wire";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  homeAssistantConnection,
  homeAssistantRequest,
  homeAssistantUrl,
} from "./home-assistant";
import { HttpError } from "./http-error";
import { portionLabel, type FeedLink } from "./manual-feed";

const bindingSchema = z
  .object({
    householdId: z.string().min(1),
    deviceId: z.string().min(1),
    homeAssistantOrigin: z.string().url(),
    homeAssistantDeviceId: z.string().regex(/^[a-f0-9]{32}$/),
    maxPortions: z.number().int().min(1).max(10).default(1),
    enabled: z.boolean().default(false),
    trial: z.custom<Trial>(validTrial).optional(),
    // An empty-hopper run still sends the same real, supervised motor command.
    emptyHopper: z.literal(true).optional(),
  })
  .strict()
  .refine(
    (value) =>
      (!value.trial || value.maxPortions === 1) &&
      (!value.emptyHopper || !!value.trial),
  );

export type Binding = z.infer<typeof bindingSchema>;
type Connection = Awaited<ReturnType<typeof homeAssistantConnection>>;

// Operator-owned and opt-in. Never select a feeder by name, IP, list order or a
// browser-provided Home Assistant target. The pilot binds one physical device.
export async function feederBinding(householdId: string, deviceId: string) {
  const path = process.env.LOCAL_FEEDER_FILE;
  if (!path) return null;
  try {
    const file = await open(
      /* turbopackIgnore: true */ path,
      constants.O_RDONLY | constants.O_NONBLOCK,
    );
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > 4096) throw Error();
      const b = bindingSchema.parse(JSON.parse(await file.readFile("utf8")));
      if (b.trial && info.mode & 0o077) throw Error();
      return b.householdId === householdId && b.deviceId === deviceId
        ? b
        : null;
    } finally {
      await file.close();
    }
  } catch {
    throw new HttpError(
      503,
      "Check the local feeder configuration on the Niblie server.",
    );
  }
}

// The event entity name may contain the serial number. Keep it inside HA.
const directory = `{%- set ns = namespace(rows=[]) -%}
{%- set local = integration_entities("petlibro_local") -%}
{%- for e in states.event if e.entity_id in local -%}
  {%- set id = device_id(e.entity_id) -%}
  {%- set a = e.attributes -%}
  {%- if id and device_attr(id,"model") == "PLAF103" and device_attr(id,"manufacturer") == "Petlibro" and "grain_dispensed" in a.get("event_types",[]) -%}
    {%- set ns.rows = ns.rows + [{"device":id, "state":e.state,
      "type":a.get("event_type"), "feedType":a.get("feed_type"),
      "expected":a.get("expected_portions"), "actual":a.get("portions"),
      "short":a.get("short_fed"), "message":a.get("message_id"),
      "deviceTime":a.get("timestamp")}] -%}
  {%- endif -%}
{%- endfor -%}
{{ {"now":now().isoformat(),"rows":ns.rows} | to_json }}`;

const snapshot = z.object({
  now: z.iso.datetime({ offset: true }),
  rows: z
    .array(
      z.object({
        device: z.string(),
        state: z.string(),
        type: z.unknown(),
        feedType: z.unknown(),
        expected: z.unknown(),
        actual: z.unknown(),
        short: z.unknown(),
        message: z.unknown(),
        deviceTime: z.unknown().optional(),
      }),
    )
    .max(50),
});
type EventRow = z.infer<typeof snapshot>["rows"][number];

async function readDirectory(connection: Connection, signal: AbortSignal) {
  const response = await homeAssistantRequest(
    connection,
    "/api/template",
    signal,
    directory,
  );
  return snapshot.parse(await response.json());
}

export async function inspectFeeders(
  connection: Connection,
  supervised = false,
) {
  const signal = AbortSignal.timeout(6000);
  const [services, events] = await Promise.all([
    homeAssistantRequest(connection, "/api/services", signal).then((r) =>
      r.json(),
    ),
    readDirectory(connection, signal),
  ]);
  const action =
    Array.isArray(services) &&
    services.some(
      (s) =>
        s?.domain === "petlibro_local" &&
        (supervised
          ? ["cmd", "payload", "device_id", "wait_for_ack"].every(
              (key) => s.services?.send_command?.fields?.[key],
            )
          : s.services?.feed?.fields?.portions &&
            s.services.feed.fields.device_id),
    );
  return { action, ...events };
}

const eventTime = z.iso.datetime({ offset: true });
const messageId = z.union([
  z.string().trim().min(1).max(256),
  z.number().int().positive(),
]);
export function availableOutput(state: string) {
  return state === "unknown" || eventTime.safeParse(state).success;
}

type Directory = z.infer<typeof snapshot>;

function matchingOutput(data: Directory, binding: Binding) {
  const matches = data.rows.filter(
    (row) => row.device === binding.homeAssistantDeviceId,
  );
  return matches.length === 1 ? matches[0] : null;
}

function findEvent(data: Directory, binding: Binding) {
  const event = matchingOutput(data, binding);
  if (!event)
    throw new HttpError(
      409,
      "Check the local PLAF103 pairing in Home Assistant.",
    );
  if (!availableOutput(event.state))
    throw new HttpError(
      409,
      "The local feeder is offline. Check its connection.",
    );
  return event;
}

const portions = z.int().min(0).max(255);

function deviceTimestamp(time: unknown) {
  const value = z.int().positive().safeParse(time);
  if (!value.success) return NaN;
  return value.data < 1e11 ? value.data * 1000 : value.data;
}

// Render only validated output counts. HA's event timestamp is the time the
// last feed was reported. "unknown" is normal before the first output event.
export function feedLink(data: Directory, binding: Binding): FeedLink {
  const row = matchingOutput(data, binding);
  const status: FeedLink = {
    state: !row
      ? "unverified"
      : availableOutput(row.state)
        ? "online"
        : row.state === "unavailable"
          ? "offline"
          : "unverified",
    checkedAt: data.now,
    lastOutput: null,
  };
  if (
    !row ||
    row.type !== "grain_dispensed" ||
    !eventTime.safeParse(row.state).success ||
    Date.parse(row.state) > Date.parse(data.now)
  )
    return status;
  const actual = portions.safeParse(row.actual);
  const expected = portions.safeParse(row.expected);
  if (!actual.success || (row.expected != null && !expected.success))
    return status;
  const source =
    row.feedType === 1 ? "Scheduled" : row.feedType === 2 ? "Manual" : "Feeder";
  const count =
    expected.success && actual.data !== expected.data
      ? actual.data + " of " + portionLabel(expected.data)
      : portionLabel(actual.data);
  status.lastOutput = { at: row.state, summary: source + " · " + count };
  return status;
}

// Use only a completed scheduled output with counts and the integration's
// matching short-feed flag. A heartbeat, manual output or clock correction
// cannot establish whether a scheduled feed succeeded.
export function scheduledOutput(
  data: Directory,
  binding: Binding,
  now = Date.now(),
) {
  const row = matchingOutput(data, binding);
  if (
    !row ||
    row.type !== "grain_dispensed" ||
    row.feedType !== 1 ||
    !eventTime.safeParse(row.state).success
  )
    return;
  const reportedAt = Date.parse(row.state);
  if (
    !Number.isFinite(reportedAt) ||
    reportedAt > Date.parse(data.now) ||
    reportedAt > now
  )
    return;
  if (row.deviceTime != null) {
    const deviceAt = deviceTimestamp(row.deviceTime);
    if (
      !Number.isFinite(deviceAt) ||
      Math.abs(reportedAt - deviceAt) > 5 * 60_000
    )
      return;
  }
  const actual = portions.safeParse(row.actual);
  const expected = portions.safeParse(row.expected);
  const message = messageId.safeParse(row.message);
  if (
    !actual.success ||
    !expected.success ||
    expected.data < 1 ||
    !message.success ||
    row.short !== actual.data < expected.data
  )
    return;
  return {
    reportedAt: new Date(reportedAt),
    message: message.data,
    actual: actual.data,
    expected: expected.data,
  };
}

export async function inspectBinding(binding: Binding, readOnly = false) {
  try {
    const connection = await homeAssistantConnection(binding.householdId);
    if (connection.url !== binding.homeAssistantOrigin)
      throw new HttpError(
        409,
        "Home Assistant changed. Check the local feeder pairing.",
      );
    const data =
      binding.enabled && !readOnly
        ? await inspectFeeders(connection, !!binding.trial)
        : {
            ...(await readDirectory(
              connection,
              AbortSignal.timeout(readOnly ? 2500 : 6000),
            )),
            action: false,
          };
    return { connection, binding, data };
  } catch (e) {
    if (e instanceof HttpError && e.status === 409) throw e;
    throw new HttpError(
      503,
      "Cannot verify the local feeder. Check Home Assistant.",
    );
  }
}

function requireDispensing(binding: Binding) {
  if (!binding.enabled)
    throw new HttpError(
      409,
      "Local dispensing is switched off on this server.",
    );
  if (
    binding.trial &&
    (!trialOpen(binding.trial, Date.now()) || binding.maxPortions !== 1)
  )
    throw new HttpError(
      409,
      "The supervised test is closed. Monitoring continues.",
    );
}

export function readyFeeder({
  connection,
  binding,
  data,
}: Awaited<ReturnType<typeof inspectBinding>>) {
  requireDispensing(binding);
  if (!data.action)
    throw new HttpError(
      409,
      "The local PLAF103 feeding action is unavailable.",
    );
  if (binding.trial && Math.abs(Date.parse(data.now) - Date.now()) > 4000)
    throw new HttpError(
      409,
      "Check the clocks on Home Assistant and Niblie before testing.",
    );
  const before = findEvent(data, binding);
  const age = Date.parse(data.now) - Date.parse(before.state);
  if (age < 120000)
    throw new HttpError(
      409,
      "The feeder just ran. Check the bowl and wait two minutes.",
    );
  return { connection, binding, before, sampledAt: Date.parse(data.now) };
}

export async function connectedFeeder(binding: Binding) {
  // A disabled write must fail locally even when Home Assistant is offline.
  requireDispensing(binding);
  return readyFeeder(await inspectBinding(binding));
}

type Ready = Awaited<ReturnType<typeof connectedFeeder>>;
type Result = {
  status: "reported" | "short" | "failed" | "unknown";
  reportedPortions: number | null;
  reportedAt?: Date;
};
const uncertain: Result = { status: "unknown", reportedPortions: null };

// The HA action waits for a device ACK. Only a separate, fresh manual output
// event reports portions. No server-generated command ID is echoed in this event.
export function outputResult(
  before: EventRow,
  next: EventRow,
  sampledAt: number,
  now: number,
  portions: number,
): Result | null {
  if (next.state === before.state) return null;
  const at = Date.parse(next.state);
  // The device can upload older reports after reconnecting. Event time in
  // Home Assistant alone cannot distinguish these from a new manual output.
  const deviceAt =
    next.deviceTime == null ? undefined : deviceTimestamp(next.deviceTime);
  const isShort = typeof next.actual === "number" && next.actual < portions;
  if (
    next.device !== before.device ||
    !eventTime.safeParse(next.state).success ||
    ![at, sampledAt, now].every(Number.isFinite) ||
    at <= sampledAt ||
    at > now ||
    (deviceAt !== undefined &&
      (!Number.isFinite(deviceAt) ||
        deviceAt < sampledAt - 5000 ||
        deviceAt > at + 5000)) ||
    next.type !== "grain_dispensed" ||
    next.feedType !== 2 ||
    next.expected !== portions ||
    !messageId.safeParse(next.message).success ||
    next.message === before.message ||
    typeof next.actual !== "number" ||
    !Number.isInteger(next.actual) ||
    next.actual < 0 ||
    next.actual > portions ||
    next.short !== isShort
  )
    return uncertain;
  return {
    status: next.actual === 0 ? "failed" : next.short ? "short" : "reported",
    reportedPortions: next.actual,
  };
}

// Called once, only after the durable claim. No background queue, redirects,
// fallback service or retry of a POST, including on timeouts and malformed ACKs.
export async function sendPortions(
  ready: Ready,
  portions: number,
  claimId: string,
): Promise<Result> {
  const { connection, binding, before, sampledAt } = ready;
  if (
    !binding.enabled ||
    !Number.isInteger(portions) ||
    portions < 1 ||
    portions > binding.maxPortions
  )
    throw new HttpError(409, "Check the portion limit for this feeder.");
  try {
    // Check again after the reservation. A supervised session can never
    // fall back to an unsigned action, even on timeout or expiry.
    const current = await feederBinding(binding.householdId, binding.deviceId);
    if (JSON.stringify(current) !== JSON.stringify(binding)) return uncertain;
    requireDispensing(binding);
    const device_id = binding.homeAssistantDeviceId;
    const action = binding.trial ? "send_command" : "feed";
    const body = binding.trial
      ? {
          device_id,
          cmd: trialCommand,
          payload: signedPortion(binding.trial, device_id, claimId, Date.now()),
          wait_for_ack: true,
        }
      : { device_id, portions };
    const response = await fetch(
      new URL(
        "/api/services/petlibro_local/" + action,
        homeAssistantUrl(connection.url),
      ),
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(11000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + connection.token,
        },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok || !Array.isArray(await response.json())) return uncertain;
    // A supervised PLAF103 returned its independent motor report after
    // 20 seconds. Wait for a delayed report without replaying the POST.
    const signal = AbortSignal.timeout(45000);
    while (!signal.aborted) {
      const events = await readDirectory(connection, signal);
      const event = findEvent(events, binding);
      const result = outputResult(
        before,
        event,
        sampledAt,
        Date.parse(events.now),
        portions,
      );
      if (result)
        return result.status === "unknown"
          ? result
          : { ...result, reportedAt: new Date(event.state) };
      await delay(1000, undefined, { signal });
    }
  } catch {
    // The motor may already have run even when the response never arrived.
  }
  return uncertain;
}
