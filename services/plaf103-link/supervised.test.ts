import { test, type TestContext } from "node:test";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { CommissioningPolicy } from "./policy.ts";
import { SupervisedPolicy, supervision } from "./supervised.ts";
import { privateConfig } from "./runtime.ts";
import { trialCommand, signedPortion, validTrial } from "./trial-wire.ts";

const serial = "SYNTHETIC00000001";
const target = "a".repeat(32);
const service = "service/sub";
const motor = "MANUAL_FEEDING_SERVICE";
const bytes = (data: unknown) => Buffer.from(JSON.stringify(data));
const pulse = (p: CommissioningPolicy, at = Date.now()) =>
  p.fromDevice("heart/post", bytes({ cmd: "HEARTBEAT" }), at);

function bench(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "niblie-supervised-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const time = Date.now();
  const trial = {
    key: randomBytes(32).toString("hex"),
    starts: time - 12000,
    expires: time + 90000,
  };
  const config = { serial, homeAssistantDeviceId: target, trial };
  const newPolicy = () => new SupervisedPolicy(config, serial, folder);
  const packet = (issued = Date.now()) => ({
    cmd: trialCommand,
    ts: Date.now(),
    msgId: randomUUID().replaceAll("-", ""),
    ...signedPortion(trial, target, randomUUID(), issued),
  });
  return { folder, trial, config, newPolicy, packet };
}

test("normal monitoring rejects a valid signed release and raw commands", (t) => {
  const { packet } = bench(t);
  const policy = new CommissioningPolicy();
  pulse(policy);
  assert.equal(policy.toDevice(service, bytes(packet())), undefined);
  assert.equal(
    policy.toDevice(
      service,
      bytes({ cmd: motor, ts: Date.now(), msgId: "f".repeat(32), grainNum: 1 }),
    ),
    undefined,
  );
});

test("supervision requires the exact pairing, private files and bounded lifetime", (t) => {
  const { trial, config, folder } = bench(t);
  assert.throws(
    () => new SupervisedPolicy(config, "SYNTHETIC00000002", folder),
  );
  for (const data of [
    { ...config, portions: 2 },
    { ...config, trial: { ...trial, starts: trial.expires } },
    { ...config, trial: { ...trial, extra: 2 } },
  ])
    assert.equal(supervision.safeParse(data).success, false);
  assert.equal(validTrial({ ...trial, expires: trial.starts + 600001 }), false);
  assert.equal(validTrial({ ...trial, key: "a".repeat(63) }), false);
  const file = join(folder, "settings");
  writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
  assert.deepEqual(privateConfig(file), config);
  symlinkSync(file, file + ".link");
  assert.throws(() => privateConfig(file + ".link"));
  chmodSync(file, 0o644);
  assert.throws(() => privateConfig(file));
});

test("fresh session, heartbeat, signature, target, time and strict fields are mandatory", (t) => {
  const { newPolicy, packet, folder, trial } = bench(t);
  const p = newPolicy();
  const valid = packet();
  assert.equal(p.toDevice(service, bytes(valid)), undefined);
  pulse(p, Date.now() - 91000);
  assert.equal(p.toDevice(service, bytes(valid)), undefined);
  pulse(p);
  p.clear();
  assert.equal(p.toDevice(service, bytes(valid)), undefined);
  pulse(p);
  for (const change of [
    { cmd: motor },
    { cmd: "DEVICE_REBOOT" },
    { grainNum: 1 },
    { plans: [] },
    { ts: Date.now() - 6000 },
    { ts: Date.now() + 7000 },
    { signature: "b".repeat(64) },
    { request: randomUUID() },
    { msgId: "foreign" },
    signedPortion(trial, "f".repeat(32), randomUUID(), Date.now()),
    signedPortion(
      { ...trial, key: "e".repeat(64) },
      target,
      randomUUID(),
      Date.now(),
    ),
    packet(Date.now() - 6000),
    packet(Date.now() + 2000),
  ])
    assert.equal(
      p.toDevice(service, bytes({ ...valid, ...change })),
      undefined,
    );
  assert.equal(p.toDevice("event/sub", bytes(valid)), undefined);
  assert.equal(p.toDevice(service, Buffer.alloc(1025)), undefined);
  assert.equal(p.toDevice(service, Buffer.from("{broken")), undefined);
  pulse(p, trial.expires);
  assert.equal(
    p.toDevice(service, bytes(packet(trial.expires - 1)), trial.expires),
    undefined,
  );
  assert.deepEqual(readdirSync(folder), []);
});

test("only one fixed portion can pass, including after a restart or simultaneous requests", (t) => {
  const { newPolicy, packet, folder } = bench(t);
  const p = newPolicy(),
    second = newPolicy();
  pulse(p);
  pulse(second);
  const intent = packet();
  const result = JSON.parse(p.toDevice(service, bytes(intent))!);
  assert.deepEqual(result, {
    cmd: motor,
    grainNum: 1,
    msgId: intent.msgId,
    ts: result.ts,
  });
  assert.ok(Math.abs(result.ts - Date.now()) < 3000);
  assert.equal(readdirSync(folder).length, 1);
  assert.equal(p.toDevice(service, bytes(intent)), undefined);
  assert.equal(second.toDevice(service, bytes(packet())), undefined);
  const restarted = newPolicy();
  pulse(restarted);
  assert.equal(restarted.toDevice(service, bytes(packet())), undefined);
  const ack = { cmd: motor, msgId: intent.msgId, code: 0 };
  assert.equal(
    p.fromDevice("service/post", bytes({ ...ack, msgId: "1".repeat(32) })),
    undefined,
  );
  assert.deepEqual(
    JSON.parse(
      p.fromDevice("service/post", bytes({ ...ack, secret: "do not pass" }))!,
    ),
    ack,
  );
  assert.equal(p.fromDevice("service/post", bytes(ack)), undefined);
  p.clear();
  pulse(p);
  assert.equal(p.toDevice(service, bytes(packet())), undefined);
});

test("a recent grain event or insecure state directory blocks release", (t) => {
  const { newPolicy, packet, folder } = bench(t);
  const p = newPolicy();
  pulse(p);
  assert.ok(
    p.fromDevice(
      "event/post",
      bytes({
        cmd: "GRAIN_OUTPUT_EVENT",
        execStep: "GRAIN_START",
        msgId: "already-running",
      }),
    ),
  );
  p.clear();
  pulse(p);
  assert.equal(p.toDevice(service, bytes(packet())), undefined);
  const q = newPolicy();
  pulse(q);
  chmodSync(folder, 0o755);
  assert.equal(q.toDevice(service, bytes(packet())), undefined);
  chmodSync(folder, 0o700);
  assert.equal(q.toDevice(service, bytes(packet())), undefined);
  assert.deepEqual(readdirSync(folder), []);
});
