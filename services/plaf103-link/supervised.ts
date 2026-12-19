import { createHash, timingSafeEqual } from "node:crypto";
import {
  openSync,
  closeSync,
  fsyncSync,
  lstatSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { CommissioningPolicy } from "./policy.ts";
import {
  signedPortion,
  trialCommand,
  trialOpen,
  validTrial,
  type Trial,
} from "./trial-wire.ts";

const id = z.string().regex(/^[0-9a-f]{32}$/);
const signed = z.strictObject({
  cmd: z.literal(trialCommand),
  msgId: id,
  ts: z.int().positive(),
  request: z.uuidv4(),
  issued: z.int().positive(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});
const acknowledgement = z.object({
  cmd: z.literal("MANUAL_FEEDING_SERVICE"),
  msgId: id,
  code: z.int(),
  ts: z.int().positive().optional(),
});

export const supervision = z.strictObject({
  serial: z.string().regex(/^[a-zA-Z0-9]{17}$/),
  homeAssistantDeviceId: id,
  trial: z.custom<Trial>(validTrial),
});

// Persist the one-use marker and its directory entry before release. When
// storage fails, leave the request spent even if no output is possible.
function consume(folder: string, trial: Trial) {
  const state = lstatSync(folder);
  if (!isAbsolute(folder) || !state.isDirectory() || (state.mode & 0o077) !== 0)
    throw Error();
  const name = createHash("sha256").update(trial.key).digest("hex") + ".spent";
  const parent = openSync(folder, "r");
  try {
    const marker = openSync(join(folder, name), "wx", 0o600);
    try {
      writeFileSync(marker, "Used\n");
      fsyncSync(marker);
    } finally {
      closeSync(marker);
    }
    fsyncSync(parent);
  } finally {
    closeSync(parent);
  }
}

export class SupervisedPolicy extends CommissioningPolicy {
  #target: string;
  #trial: Trial;
  #folder: string;
  #used = false;
  #heartbeat?: number;
  #grainAt?: number;
  #pending?: { id: string; until: number };

  constructor(
    config: z.infer<typeof supervision>,
    serial: string,
    stateDirectory: string,
  ) {
    super();
    const checked = supervision.parse(config);
    if (serial !== checked.serial) throw Error("Trial pairing mismatch");
    this.#target = checked.homeAssistantDeviceId;
    this.#trial = { ...checked.trial };
    this.#folder = stateDirectory;
  }

  override clear() {
    super.clear();
    this.#heartbeat = undefined;
    this.#pending = undefined;
  }

  override fromDevice(topic: string, body: Buffer, now = Date.now()) {
    const permitted = super.fromDevice(topic, body, now);
    if (permitted) {
      if (topic === "heart/post") {
        if (this.#heartbeat === undefined)
          console.info("Supervised link received a heartbeat");
        this.#heartbeat = now;
      }
      if (
        topic === "event/post" &&
        JSON.parse(permitted).cmd === "GRAIN_OUTPUT_EVENT"
      )
        this.#grainAt = now;
      return permitted;
    }
    if (
      !this.#pending ||
      now >= this.#pending.until ||
      topic !== "service/post" ||
      body.length > 8192
    )
      return;
    try {
      const ack = acknowledgement.parse(JSON.parse(body.toString("utf8")));
      if (ack.msgId !== this.#pending.id) return;
      this.#pending = undefined;
      return JSON.stringify(ack);
    } catch {
      return;
    }
  }

  override toDevice(topic: string, body: Buffer, now = Date.now()) {
    const permitted = super.toDevice(topic, body, now);
    if (permitted) return permitted;
    if (
      this.#used ||
      !trialOpen(this.#trial, now) ||
      topic !== "service/sub" ||
      body.length > 1024 ||
      this.#heartbeat === undefined ||
      now < this.#heartbeat ||
      now - this.#heartbeat > 90_000 ||
      (this.#grainAt !== undefined && now - this.#grainAt < 120_000)
    )
      return;
    try {
      const packet = signed.parse(JSON.parse(body.toString("utf8")));
      if (
        Math.abs(now - packet.ts) > 5000 ||
        packet.issued > now + 1000 ||
        now - packet.issued > 5000
      )
        return;
      const { signature } = signedPortion(
        this.#trial,
        this.#target,
        packet.request,
        packet.issued,
      );
      if (
        !timingSafeEqual(
          Buffer.from(signature, "hex"),
          Buffer.from(packet.signature, "hex"),
        )
      )
        return;
      this.#used = true;
      consume(this.#folder, this.#trial);
      const release = Date.now();
      if (
        !trialOpen(this.#trial, release) ||
        release - packet.issued > 5000 ||
        release < now - 1000
      )
        return;
      this.#pending = { id: packet.msgId, until: release + 8000 };
      console.info(
        "Single supervised request spent. Check for a separate output report.",
      );
      // No caller-specified quantity or additional input reaches the device.
      return JSON.stringify({
        cmd: "MANUAL_FEEDING_SERVICE",
        grainNum: 1,
        msgId: packet.msgId,
        ts: release,
      });
    } catch {
      return;
    }
  }
}
