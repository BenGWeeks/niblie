import { Aedes } from "aedes";
import mqtt from "mqtt";
import { createServer, Socket } from "node:net";
import { once } from "node:events";
import { z } from "zod";
import { CommissioningPolicy } from "./policy.ts";

const privateIp = z
  .ipv4()
  .refine(
    (s) =>
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s) &&
      !/\.(0|255)$/.test(s),
  );
export const configSchema = z
  .strictObject({
    model: z.literal("PLAF103"),
    serial: z.string().regex(/^[a-zA-Z0-9]{17}$/),
    bindAddress: privateIp,
    feederAddress: privateIp,
    brokerHost: z.union([privateIp, z.literal("mosquitto")]),
    brokerUser: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
    brokerPassword: z.string().min(24).max(256),
  })
  .refine((c) => {
    const subnet = c.bindAddress.slice(0, c.bindAddress.lastIndexOf(".") + 1);
    return (
      c.feederAddress.startsWith(subnet) &&
      c.feederAddress !== c.bindAddress &&
      !c.brokerHost.startsWith(subnet)
    );
  });
export type Config = z.infer<typeof configSchema>;

export async function openLink(
  config: Config,
  listenPort = 1883,
  brokerPort = 1883,
  policy: CommissioningPolicy = new CommissioningPolicy(),
) {
  const prefix = "dl/PLAF103/" + config.serial + "/device/";
  const replyTopics = ["event/sub", "ntp/sub", "service/sub"].map(
    (s) => prefix + s,
  );
  const allowedFilters = new Set([
    ...replyTopics,
    prefix + "+/sub",
    prefix + "broadcast/sub",
  ]);
  const allowedPosts = new Set(
    ["event/post", "heart/post", "ntp/post", "service/post"].map(
      (s) => prefix + s,
    ),
  );
  let ready = false;

  // The fixed firmware login is shared across hardware. Authentication to the
  // isolated network must be enforced by the AP. Only this client on its
  // reserved address can open a session. Do not store or reuse its password.
  const local = await Aedes.createBroker({
    connectTimeout: 5000,
    maximumPacketSize: 16384,
    maxSubscriptions: 5,
    maxTopicLevels: 8,
    maxInflightInbound: 8,
    queueLimit: 8,
    preConnect(_client, packet, done) {
      // Firmware requests a persistent session. Never keep stale deliveries.
      packet.clean = true;
      done(
        null,
        ready &&
          !packet.will &&
          packet.protocolVersion === 3 &&
          packet.clientId === config.serial,
      );
    },
    authenticate(client, _user, _password, done) {
      done(
        null,
        client.conn instanceof Socket &&
          client.conn.remoteAddress === config.feederAddress &&
          client.id === config.serial,
      );
    },
    authorizeSubscribe(_client, sub, done) {
      done(null, allowedFilters.has(sub.topic) ? sub : null);
    },
    authorizePublish(_client, packet, done) {
      if (
        !packet.retain &&
        packet.qos <= 1 &&
        allowedPosts.has(packet.topic) &&
        packet.payload.length <= 8192
      )
        done(null);
      else done(new Error("Unsupported feeder publication"));
    },
    authorizeForward(_client, packet) {
      return replyTopics.includes(packet.topic) && !packet.retain
        ? packet
        : null;
    },
  });
  let peer: Socket | undefined;
  const upstream = mqtt.connect({
    protocol: "mqtt",
    host: config.brokerHost,
    port: brokerPort,
    username: config.brokerUser,
    password: config.brokerPassword,
    clean: true,
    queueQoSZero: false,
    resubscribe: false,
    reconnectPeriod: 5000,
    connectTimeout: 5000,
    protocolVersion: 4,
  });
  upstream.on("connect", () => {
    upstream.subscribe(replyTopics, { qos: 0 }, (err, granted) => {
      ready =
        upstream.connected &&
        !err &&
        granted?.length === replyTopics.length &&
        granted.every((g) => g.qos === 0);
      console.info(ready ? "Private broker ready" : "Check broker access");
    });
  });
  upstream.on("error", () => console.warn("Private broker connection failed"));
  upstream.on("close", () => {
    ready = false;
    policy.clear();
    peer?.destroy();
  });
  local.on("clientReady", () => console.info("Feeder connected"));
  local.on("clientDisconnect", () => console.info("Feeder disconnected"));
  local.on("publish", (packet, client) => {
    if (
      !client ||
      client.conn !== peer ||
      !ready ||
      !upstream.connected ||
      !allowedPosts.has(packet.topic) ||
      packet.retain
    )
      return;
    const data = policy.fromDevice(
      packet.topic.slice(prefix.length),
      Buffer.from(packet.payload),
    );
    if (data) upstream.publish(packet.topic, data, { qos: 0, retain: false });
  });
  upstream.on("message", (topic, body, packet) => {
    if (
      !ready ||
      !peer ||
      peer.destroyed ||
      !local.connectedClients ||
      packet.retain ||
      packet.dup ||
      !replyTopics.includes(topic)
    )
      return;
    const data = policy.toDevice(topic.slice(prefix.length), body);
    if (data)
      local.publish(
        {
          cmd: "publish",
          topic,
          payload: Buffer.from(data),
          qos: 0,
          dup: false,
          retain: false,
        },
        () => {},
      );
  });

  const server = createServer((socket) => {
    if (
      !ready ||
      (peer && !peer.destroyed) ||
      socket.remoteAddress !== config.feederAddress ||
      socket.localAddress !== config.bindAddress
    ) {
      socket.destroy();
      return;
    }
    peer = socket;
    socket.on("close", () => {
      if (peer === socket) {
        peer = undefined;
        policy.clear();
      }
    });
    local.handle(socket);
  });
  server.maxConnections = 2;
  async function close() {
    ready = false;
    peer?.destroy();
    if (server.listening) server.close();
    await upstream.endAsync(true);
    await new Promise<void>((resolve) => local.close(resolve));
  }
  try {
    server.listen(listenPort, config.bindAddress);
    await once(server, "listening");
  } catch (err) {
    await close();
    throw err;
  }
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Missing listen address");
  return { port: address.port, ready: () => ready, close };
}
