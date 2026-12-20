import { test } from "node:test";
import assert from "node:assert/strict";
import { configSchema } from "./link.ts";
import { CommissioningPolicy } from "./policy.ts";

const p = (o: unknown) => Buffer.from(JSON.stringify(o));
const now = Date.now();
const receipt = {
  cmd: "GRAIN_OUTPUT_EVENT",
  msgId: "ref1",
  execStep: "GRAIN_END",
  ts: now,
  actualGrainNum: 0,
  expectGrainNum: 1,
  type: 1,
  planId: 7,
};
const ask = { cmd: "GET_FEEDING_PLAN_EVENT", msgId: "abc", ts: now };
const ack = { ...ask, code: 0 };

test("configuration is for one PLAF103 on a private, separate network", () => {
  const local = (host: number, subnet = 1) => [10, 33, subnet, host].join(".");
  const base = {
    model: "PLAF103",
    serial: "SYNTHETIC00000001",
    bindAddress: local(1),
    feederAddress: local(20),
    brokerHost: "mosquitto",
    brokerUser: "bridge",
    brokerPassword: "test".repeat(8),
  };
  assert.ok(configSchema.safeParse(base).success);
  for (const change of [
    { model: "PLAF203" },
    { serial: "+" },
    { bindAddress: "0.0.0.0" },
    { bindAddress: "::" },
    { feederAddress: local(20, 2) },
    { feederAddress: base.bindAddress },
    { brokerHost: local(2) },
    { brokerHost: "example.org" },
    { brokerHost: "192.0.2.15" },
    { brokerPassword: "" },
    { enabled: true },
  ]) {
    assert.equal(configSchema.safeParse({ ...base, ...change }).success, false);
  }
});
test("only a matching, fresh acknowledgement can reach the device", () => {
  const gate = new CommissioningPolicy();
  const reply = (data: unknown, time = now) =>
    gate.toDevice("event/sub", p(data), time);
  assert.equal(reply(ack), undefined);
  assert.ok(gate.fromDevice("event/post", p(ask), now));
  for (const bad of [
    { plans: [] },
    { plans: [{}] },
    { grainNum: 1 },
    { schedule: [] },
    { msgId: "b" },
    { code: 1 },
    { cmd: "DEVICE_REBOOT" },
    { ts: now - 12000 },
  ]) {
    assert.equal(reply({ ...ack, ...bad }), undefined);
  }
  assert.deepEqual(JSON.parse(reply(ack)!), ack);
  assert.equal(reply(ack), undefined);
  gate.fromDevice("event/post", p(ask), now);
  assert.equal(reply({ ...ack, ts: now + 11000 }, now + 11000), undefined);
  gate.fromDevice("event/post", p(ask), now);
  gate.clear();
  assert.equal(reply(ack), undefined);
});
test("monitoring forbids motor, write, and reboot commands even with a valid message ID", () => {
  const gate = new CommissioningPolicy();
  const get = { cmd: "ATTR_GET_SERVICE", ts: now, msgId: "get-1" };
  assert.ok(gate.toDevice("service/sub", p(get), now));
  for (const change of [
    { cmd: "MANUAL_FEEDING_SERVICE", grainNum: 1 },
    { cmd: "ATTR_SET_SERVICE" },
    { cmd: "DEVICE_REBOOT" },
    { cmd: "NTP" },
    { plans: [] },
    { grainNum: 1 },
    { ts: now + 20000 },
  ]) {
    for (const topic of [
      "service/sub",
      "event/sub",
      "ntp/sub",
      "broadcast/sub",
    ])
      assert.equal(
        gate.toDevice(topic, p({ ...get, ...change }), now),
        undefined,
      );
  }
});
test("only the expected event fields reach HA and zero output stays zero", () => {
  const gate = new CommissioningPolicy();
  const data = gate.fromDevice(
    "event/post",
    p({ ...receipt, wifi: "omitted", mac: "omitted", unknown: 42 }),
    now,
  );
  assert.deepEqual(JSON.parse(data!), receipt);
  for (const bad of [
    { actualGrainNum: undefined },
    { actualGrainNum: -1 },
    { actualGrainNum: "3" },
    { msgId: [] },
    { expectGrainNum: 0.5 },
    { execStep: "other" },
  ]) {
    assert.equal(
      gate.fromDevice("event/post", p({ ...receipt, ...bad }), now),
      undefined,
    );
  }
  assert.equal(gate.fromDevice("heart/post", p(receipt), now), undefined);
  assert.equal(gate.fromDevice("event/post", Buffer.from("{"), now), undefined);
  assert.equal(
    gate.fromDevice("event/post", Buffer.alloc(8193), now),
    undefined,
  );
  assert.equal(
    gate.toDevice(
      "event/sub",
      p({
        cmd: receipt.cmd,
        code: 0,
        ts: now,
        msgId: "ref1",
        execStep: "GRAIN_START",
      }),
      now,
    ),
    undefined,
  );
  assert.ok(
    gate.toDevice(
      "event/sub",
      p({
        cmd: receipt.cmd,
        code: 0,
        ts: now,
        msgId: "ref1",
        execStep: "GRAIN_END",
      }),
      now,
    ),
  );
});
test("time reply is allowed only for a pending NTP request", () => {
  const gate = new CommissioningPolicy();
  const n = p({
    cmd: "NTP",
    ts: now,
    timezone: 0,
    code: 0,
    calibrationTag: true,
  });
  assert.equal(gate.toDevice("ntp/sub", n, now), undefined);
  gate.fromDevice("ntp/post", p({ cmd: "NTP", ts: now }), now);
  assert.ok(gate.toDevice("ntp/sub", n, now));
  assert.equal(gate.toDevice("ntp/sub", n, now), undefined);
});
