import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import mqtt, { type MqttClient } from "mqtt";
import { Aedes } from "aedes";
import { openLink, type Config } from "./link.ts";

const loop = "127.0.0.1";
const config: Config = {
  model: "PLAF103",
  serial: "SYNTHETIC00000001",
  feederAddress: loop,
  bindAddress: loop,
  brokerHost: loop,
  brokerUser: "local-test",
  brokerPassword: "synthetic".repeat(3),
};
const root = "dl/PLAF103/" + config.serial + "/device/";
const post = root + "event/post",
  reply = root + "event/sub",
  cmd = root + "service/sub";
const other = "dl/PLAF203/SYNTHETIC00000002/device/";
const json = (v: unknown) => JSON.stringify(v);

async function until(check: () => boolean) {
  const end = Date.now() + 3000;
  while (!check() && Date.now() < end) await wait(15);
  assert.ok(check(), "Timed out waiting for local MQTT message");
}

test(
  "MQTT 3.1 client only receives fresh safe replies and never queued commands",
  { timeout: 12000 },
  async (t) => {
    const backend = await Aedes.createBroker({
      authenticate(_, name, secret, done) {
        done(
          null,
          name === config.brokerUser &&
            secret?.toString() === config.brokerPassword,
        );
      },
    });
    const upstream = createServer(backend.handle);
    upstream.listen(0, loop);
    await once(upstream, "listening");
    const addr = upstream.address();
    assert.ok(addr && typeof addr !== "string");
    const port = addr.port;
    const link = await openLink(config, 0, port);
    const clients: MqttClient[] = [];
    t.after(async () => {
      for (const x of clients) await x.endAsync(true);
      await link.close();
      upstream.close();
      await new Promise<void>((res) => backend.close(res));
    });
    await until(link.ready);
    const ha = await mqtt.connectAsync({
      host: loop,
      port,
      protocol: "mqtt",
      reconnectPeriod: 0,
      username: config.brokerUser,
      password: config.brokerPassword,
    });
    clients.push(ha);
    const fromDevice: string[] = [];
    await ha.subscribeAsync([post, root + "heart/post", other + "event/post"]);
    ha.on("message", (_t, body) => fromDevice.push(body.toString()));

    const received: string[] = [];
    function dial(id: string) {
      const client = mqtt.connect({
        host: loop,
        port: link.port,
        protocol: "mqtt",
        protocolVersion: 3,
        protocolId: "MQIsdp",
        clientId: id,
        clean: false,
        reconnectPeriod: 0,
        connectTimeout: 1500,
      });
      client.on("error", () => {});
      client.on("message", (_, body) => received.push(body.toString()));
      clients.push(client);
      return client;
    }
    const wrong = dial("SYNTHETIC00000002");
    await new Promise<void>((resolve) => wrong.once("close", () => resolve()));
    assert.equal(wrong.connected, false);
    const feeder = dial(config.serial);
    await new Promise<void>((resolve) =>
      feeder.once("connect", () => resolve()),
    );
    await feeder.subscribeAsync([root + "+/sub", root + "broadcast/sub"], {
      qos: 1,
    });
    const request = {
      cmd: "GET_FEEDING_PLAN_EVENT",
      msgId: "schedule",
      ts: Date.now(),
    };
    await feeder.publishAsync(post, json({ ...request, mac: "local-only" }), {
      qos: 1,
    });
    await until(() => fromDevice.length > 0);
    assert.deepEqual(JSON.parse(fromDevice[0]), request);
    const ack = { ...request, code: 0 };
    const rejected = {
      cmd: "MANUAL_FEEDING_SERVICE",
      grainNum: 1,
      ts: Date.now(),
      msgId: "ignore",
    };
    const read = { cmd: "ATTR_GET_SERVICE", ts: Date.now(), msgId: "read" };
    await ha.publishAsync(reply, json({ ...ack, plans: [] }));
    await ha.publishAsync(cmd, json(rejected));
    await ha.publishAsync(other + "service/sub", json(read));
    await ha.publishAsync(reply, json(ack));
    await ha.publishAsync(reply, json(ack));
    await ha.publishAsync(cmd, json(read));
    await until(() => received.length >= 2);
    assert.deepEqual(
      received.map((s) => JSON.parse(s)),
      [ack, read],
    );
    await feeder.endAsync();
    await wait(40);
    await ha.publishAsync(cmd, json({ ...read, msgId: "disconnected" }), {
      qos: 1,
    });
    await ha.publishAsync(cmd, json(rejected), { qos: 1, retain: true });
    const next = dial(config.serial);
    await new Promise<void>((resolve) => next.once("connect", () => resolve()));
    await next.subscribeAsync(root + "+/sub", { qos: 1 });
    await next.publishAsync(
      root + "heart/post",
      json({ cmd: "HEARTBEAT", count: 9 }),
      { qos: 1 },
    );
    await until(() => fromDevice.length >= 2);
    assert.deepEqual(JSON.parse(fromDevice[1]), { cmd: "HEARTBEAT" });
    await ha.publishAsync(cmd, json({ ...read, msgId: "after" }));
    await until(() => received.length >= 3);
    assert.deepEqual(
      received.map((s) => JSON.parse(s)),
      [ack, read, { ...read, msgId: "after" }],
    );
    // A feeder cannot use the gateway to publish as a different model or device.
    await next.publishAsync(other + "event/post", json(request));
    await wait(100);
    assert.equal(fromDevice.length, 2);
  },
);
