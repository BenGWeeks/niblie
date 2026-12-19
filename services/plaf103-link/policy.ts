import { z } from "zod";

// PLAF103 only. Project the published fields consumed by Petlibro Local 0.3.0.
// No raw payloads, device network details or MQTT credentials cross this boundary.
const id = z.union([
  z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/),
  z.int().positive(),
]);
const timestamp = z.int().nonnegative();
const step = z.enum(["GRAIN_START", "GRAIN_END"]);
const quantity = z.int().min(0).max(255);
const base = { ts: timestamp.optional(), msgId: id.optional() };
const state = z.union([z.boolean(), z.literal(0), z.literal(1)]);
const version = z.string().regex(/^[A-Za-z0-9_.-]{1,32}$/);
const report = z.object({
  ...base,
  cmd: z.enum(["ATTR_GET_SERVICE", "ATTR_PUSH_EVENT"]),
  lightSwitch: state.optional(),
  soundSwitch: state.optional(),
  disableHardwareButton: state.optional(),
});
const grain = z
  .object({
    ...base,
    cmd: z.literal("GRAIN_OUTPUT_EVENT"),
    msgId: id,
    execStep: step,
    actualGrainNum: quantity.optional(),
    expectGrainNum: quantity.optional(),
    type: z.int().min(0).max(255).optional(),
    planId: z.union([id, z.literal(0)]).optional(),
  })
  .refine((x) => x.execStep !== "GRAIN_END" || x.actualGrainNum !== undefined);
const event = z.union([
  report,
  grain,
  z.object({
    ...base,
    cmd: z.literal("DEVICE_START_EVENT"),
    softwareVersion: version.optional(),
    hardwareVersion: version.optional(),
  }),
  z.object({ ...base, cmd: z.literal("GET_FEEDING_PLAN_EVENT"), msgId: id }),
]);
const posts = new Map<string, z.ZodType>([
  ["heart/post", z.object({ ...base, cmd: z.literal("HEARTBEAT") })],
  ["event/post", event],
  ["ntp/post", z.object({ ...base, cmd: z.literal("NTP") })],
  [
    "service/post",
    z.object({
      ...base,
      cmd: z.literal("ATTR_GET_SERVICE"),
      msgId: id,
      code: z.int(),
    }),
  ],
]);

// A missing plans field preserves the saved schedule. Reject even an empty list.
// Rebuild each permitted response from the parsed object to avoid extra keys.
const ack = z.strictObject({
  cmd: z.enum([
    "ATTR_PUSH_EVENT",
    "DEVICE_START_EVENT",
    "GET_FEEDING_PLAN_EVENT",
    "GRAIN_OUTPUT_EVENT",
  ]),
  ts: timestamp,
  msgId: id,
  code: z.literal(0),
  execStep: step.optional(),
});
const clock = z.strictObject({
  cmd: z.literal("NTP"),
  ts: timestamp,
  code: z.literal(0),
  calibrationTag: z.literal(true),
  timezone: z.int().min(-12).max(14),
});
const query = z.strictObject({
  cmd: z.literal("ATTR_GET_SERVICE"),
  ts: timestamp,
  msgId: id,
});
const replies = new Map<string, z.ZodType>([
  ["event/sub", ack],
  ["ntp/sub", clock],
  ["service/sub", query],
]);

function parse(
  topic: string,
  payload: Buffer,
  schemas: Map<string, z.ZodType>,
) {
  const schema = schemas.get(topic);
  if (!schema || payload.length > 8192) return;
  try {
    const result = schema.safeParse(JSON.parse(payload.toString("utf8")));
    if (result.success)
      return result.data as {
        cmd: string;
        ts?: number;
        msgId?: string | number;
        execStep?: string;
      };
  } catch {
    /* Drop malformed packets without logging their contents. */
  }
}

type Message = NonNullable<ReturnType<typeof parse>>;
function key(p: Message) {
  return JSON.stringify([p.cmd, p.msgId, p.execStep]);
}

export class CommissioningPolicy {
  #waiting = new Map<string, number>();
  clear() {
    this.#waiting.clear();
  }
  fromDevice(topic: string, body: Buffer, now = Date.now()) {
    const p = parse(topic, body, posts);
    if (!p) return;
    if (
      topic === "ntp/post" ||
      (topic === "event/post" &&
        p.msgId !== undefined &&
        p.cmd !== "ATTR_GET_SERVICE")
    ) {
      for (const [k, expiry] of this.#waiting)
        if (expiry <= now) this.#waiting.delete(k);
      if (this.#waiting.size >= 64)
        this.#waiting.delete(this.#waiting.keys().next().value!);
      this.#waiting.set(p.cmd === "NTP" ? "NTP" : key(p), now + 10000);
    }
    return JSON.stringify(p);
  }
  toDevice(topic: string, body: Buffer, now = Date.now()) {
    const p = parse(topic, body, replies);
    if (!p || p.ts === undefined || Math.abs(now - p.ts) > 10000) return;
    if (topic !== "service/sub") {
      const k = p.cmd === "NTP" ? "NTP" : key(p);
      if ((this.#waiting.get(k) ?? 0) <= now) return;
      this.#waiting.delete(k);
    }
    return JSON.stringify(p);
  }
}
