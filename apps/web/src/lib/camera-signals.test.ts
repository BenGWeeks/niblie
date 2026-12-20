import { test, expect } from "bun:test";
import {
  currentReplay,
  sensorKind,
  parseCameraSource,
  motionDuring,
} from "./camera-signals";
import { cameraVideo, nextSegment, videoAfter } from "./camera-stream";
import { eventKind, matchesEvent } from "./moment-activity";
import { cameraKindsFor, cameraSubjects } from "./camera-events";
import type { Recording } from "./types";
test("camera subjects share a moment without becoming a pet identity", () => {
  const clip = {
    source: "motion-camera",
    cameraEvents: ["motion", "vehicle", "person", "animal"],
  } as Recording;
  expect(cameraSubjects(clip)).toBe("Person · Vehicle");
  expect(eventKind(clip)).toBe("animal");
  for (const kind of ["animal", "person", "vehicle"])
    expect(matchesEvent(clip, kind)).toBe(true);
  expect(matchesEvent(clip, "motion")).toBe(false);
  const corrected = { ...clip, animalReview: "none" as const };
  expect(matchesEvent(corrected, "animal")).toBe(false);
  expect(eventKind(corrected)).toBe("person");
  expect(matchesEvent(corrected, "vehicle")).toBe(true);
  expect(
    matchesEvent({ ...corrected, cameraEvents: ["animal"] }, "motion"),
  ).toBe(true);
  expect(matchesEvent({ ...clip, source: "scheduled-feed" }, "motion")).toBe(
    false,
  );
});
const device = "binary_sensor.demo_";
const sensor = (name: string) => device + name;
test("only this camera's known sensors are used", () => {
  const input = {
    sensors: [
      "camera.demo",
      sensor("all_occupancy"),
      sensor("unrelated"),
      sensor("car_occupancy"),
      sensor("motion_2"),
      sensor("person"),
      sensor("pet"),
      sensor("pet"),
      "binary_sensor.x;bad_pet",
    ],
    recorded: false,
    activity: [],
    latest: null,
  };
  expect(parseCameraSource(input).sensors.map(sensorKind)).toEqual([
    "vehicle",
    "motion",
    "person",
    "animal",
  ]);
  const recorded = parseCameraSource({
    ...input,
    latest: "secret-id",
    category: "motion",
    status: "ready",
    recorded: true,
    activity: ["2026-01-01T00:00:00Z"],
  });
  expect(recorded.event?.key).toHaveLength(32);
  expect(JSON.stringify(recorded)).not.toContain(input.latest ?? "secret-id");
});
test("motion class supports renamed entities on the same device without guessing a subject", () => {
  const renamed = sensor("courtyard_bewegung"),
    foreign = "binary_sensor.elsewhere";
  const input = {
    sensors: [renamed, sensor("person_detected")],
    motionSensors: [renamed, foreign],
    recorded: false,
    activity: [],
    latest: null,
  };
  const { sensors, motionSensors } = parseCameraSource(input);
  expect(sensors).toEqual(input.sensors);
  const rows = (id: string) => [
    [
      {
        entity_id: id,
        last_changed: new Date(5000).toISOString(),
        state: "on",
      },
    ],
  ];
  expect(
    motionDuring(sensors, rows(renamed), 4000, 6000, motionSensors)?.kinds,
  ).toEqual(["motion"]);
  expect(
    motionDuring(sensors, rows(foreign), 4000, 6000, motionSensors),
  ).toBeUndefined();
  expect(
    motionDuring(
      sensors,
      rows(sensor("person_detected")),
      4000,
      6000,
      motionSensors,
    )?.kinds,
  ).toEqual(["person"]);
});
test("recorded sources only offer ready motion after opt-in, once, while fresh", () => {
  const now = Date.now(),
    at = now - 2000;
  const input = {
    sensors: [],
    recorded: true,
    latest: "test-1",
    activity: [new Date(at).toISOString()],
    category: "motion",
    status: "ready",
  };
  const source = parseCameraSource(input);
  expect(currentReplay(source, new Date(at - 1), now)?.at).toBe(at);
  expect(currentReplay(source, null, now)).toBeUndefined();
  expect(currentReplay(source, new Date(at), now)).toBeUndefined();
  expect(currentReplay(source, new Date(at - 1), now + 600000)).toBeUndefined();
  expect(currentReplay(source, new Date(at - 1), at - 1)).toBeUndefined();
  for (const change of [
    { category: "on_demand" },
    { status: "pending" },
    { activity: [] },
    { activity: ["unknown"] },
    { activity: [...input.activity, ...input.activity] },
    { latest: null },
  ]) {
    const skipped = parseCameraSource({ ...input, ...change });
    expect(skipped.recorded).toBe(true);
    expect(skipped.event).toBeUndefined();
  }
});
test("only a new on edge counts, not a parked car, a different camera, or a repeated off", () => {
  const row = (entity_id: string, ts: number, state = "on") => ({
    entity_id,
    last_changed: new Date(ts).toISOString(),
    state,
  });
  const sensors = ["motion", "cat_occupancy", "vehicle", "person"].map(sensor);
  expect(
    motionDuring(
      sensors,
      [
        [
          row(sensor("motion"), 1001),
          row(sensor("cat_occupancy"), 1200),
          row(sensor("person"), 1600),
          row(sensor("vehicle"), 999),
          row(sensor("vehicle"), 1600, "off"),
          row("binary_sensor.another_vehicle", 1650),
        ],
      ],
      1000,
      2000,
    ),
  ).toEqual({ kinds: ["animal", "person"], at: 1200 });
  expect(
    motionDuring(sensors, [[row(sensor("vehicle"), 2000)]], 1000, 2000),
  ).toBeUndefined();
  expect(
    motionDuring(sensors, [[row(sensor("vehicle"), 1999)]], 1000, 2000),
  ).toEqual({ kinds: ["vehicle"], at: 1999 });
  expect(motionDuring(sensors, null, 0, 1000)).toBeUndefined();
});
test("a human correction clears an animal suggestion without losing a vehicle or person detection", () => {
  const clip: Recording = {
    id: "clip",
    deviceId: "cam",
    durationSeconds: 8,
    startedAt: new Date().toISOString(),
    source: "motion-camera",
    reviewed: true,
    cameraEvents: ["motion", "vehicle", "animal"],
    animalReview: "none",
  };
  expect(cameraKindsFor(clip)).toEqual(["vehicle"]);
  expect(
    cameraKindsFor({ ...clip, animalReview: "animals", petId: "a" }),
  ).toEqual(["animal", "vehicle"]);
});

test("recorded-only cameras never opt into a live stream", () => {
  const payload = { recorded: false, sensors: [], activity: [], latest: null };
  expect(parseCameraSource(payload).streaming).toBe(false);
  expect(parseCameraSource({ ...payload, streaming: true }).streaming).toBe(
    true,
  );
  expect(
    parseCameraSource({ ...payload, streaming: true, recorded: true })
      .streaming,
  ).toBe(false);
  expect(
    parseCameraSource({ ...payload, streaming: true, latest: "completed" })
      .streaming,
  ).toBe(false);
});

test("use only complete, timely local video segments after consent, in order", () => {
  const start = Date.parse("2026-01-25T20:00:00Z");
  const media = [
    "#EXTM3U",
    '#EXT-X-MAP:URI="init.mp4"',
    "#EXT-X-PROGRAM-DATE-TIME:2026-01-25T20:00:00Z",
    '#EXT-X-PART:DURATION=1.1,URI="./segment/0.0.m4s"',
    "#EXTINF:7.998,",
    "./segment/0.m4s",
    "#EXTINF:8.020,",
    "./segment/1.m4s",
    '#EXT-X-PART:DURATION=0.6,URI="./segment/2.0.m4s"',
  ].join("\r\n");
  expect(nextSegment(media, start, start + 17000)).toEqual({
    start,
    duration: 7998,
    name: "./segment/0.m4s",
  });
  expect(nextSegment(media, start + 1, start + 17000)).toEqual({
    start: start + 7998,
    duration: 8020,
    name: "./segment/1.m4s",
  });
  expect(videoAfter(null)).toBe(0);
  const boundary = videoAfter(new Date(start - 1000));
  expect(boundary).toBe(start + 11000);
  expect(nextSegment(media, boundary, start + 17000)).toBeUndefined();
  expect(() =>
    nextSegment(
      media.replace("#EXTINF:8.020", "#EXT-X-DISCONTINUITY\n#EXTINF:8.020"),
      start + 1,
      start + 17000,
    ),
  ).toThrow();
  expect(
    nextSegment(media.replace("7.998", "3"), start, start + 17000),
  ).toEqual({
    start: start + 3000,
    name: "./segment/1.m4s",
    duration: 8020,
  });
  expect(
    nextSegment(
      media
        .replace("7.998", "2")
        .replace("8.020", "3")
        .replace(/^#EXT-X-PART:.*$/gm, ""),
      start,
      start + 17000,
    ),
  ).toBeUndefined();
  expect(nextSegment(media, start + 8000, start + 17000)).toBeUndefined();
  expect(nextSegment(media, start, start + 40000)).toBeUndefined();
  expect(nextSegment(media, start, start - 10000)).toBeUndefined();
  for (const path of [
    "https://external.invalid/0.mp4",
    "/segment/0.m4s",
    "../segment/0.m4s",
    "segment/0.m4s?x=1",
  ]) {
    expect(() =>
      nextSegment(media.replace("./segment/0.m4s", path), start, start + 17000),
    ).toThrow();
  }
  expect(() =>
    nextSegment(
      media.replace("init.mp4", "https://external.invalid/"),
      start,
      start + 17000,
    ),
  ).toThrow();
  expect(() =>
    nextSegment(media.replace("7.998", "30"), start, start + 17000),
  ).toThrow();
  expect(() =>
    nextSegment(
      media.replace("2026-01-25T20:00:00Z", "unknown"),
      start,
      start + 17000,
    ),
  ).toThrow();
});

test("the bridge uses the configured HA origin and keeps temporary streaming paths private", async () => {
  const start = Date.now() - 8000;
  const prefix = "/api/hls/" + "a".repeat(32) + "/";
  const sent: string[] = [];
  const downloads: string[] = [];
  let mode: "ok" | "invalid" | "redirect" | "skew" | "warming" = "ok";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, listener) {
      const path = new URL(req.url).pathname;
      if (path === "/api/websocket" && listener.upgrade(req)) return;
      if (req.headers.has("authorization"))
        return new Response(null, { status: 400 });
      downloads.push(path);
      switch (path.slice(prefix.length)) {
        case "master_playlist.m3u8":
          return new Response("#EXTM3U\nplaylist.m3u8");
        case "playlist.m3u8":
          if (mode === "warming") {
            mode = "ok";
            return new Response(
              '#EXTM3U\n#EXT-X-PART:DURATION=1.1,URI="./segment/0.0.m4s"',
              { headers: { Date: new Date().toUTCString() } },
            );
          }
          return new Response(
            [
              "#EXTM3U",
              '#EXT-X-MAP:URI="init.mp4"',
              "#EXT-X-PROGRAM-DATE-TIME:" + new Date(start).toISOString(),
              "#EXTINF:8.0,",
              "segment/1.m4s",
            ].join("\n"),
            {
              headers: {
                Date: new Date(
                  Date.now() + (mode === "skew" ? 10000 : 0),
                ).toUTCString(),
              },
            },
          );
        case "init.mp4":
          return new Response("init");
        case "segment/1.m4s":
          return mode === "redirect"
            ? Response.redirect(new URL("/unexpected", req.url))
            : new Response("data");
        default:
          return new Response(null, { status: 404 });
      }
    },
    websocket: {
      open(socket) {
        socket.send(JSON.stringify({ type: "auth_required" }));
      },
      message(socket, text) {
        const message = JSON.parse(String(text));
        sent.push(message.type);
        if (message.type === "auth" && message.access_token === "test")
          socket.send(JSON.stringify({ type: "auth_ok" }));
        else if (
          message.entity_id === "camera.fixture" &&
          message.format === "hls"
        )
          socket.send(
            JSON.stringify({
              type: "result",
              id: message.id,
              success: true,
              result: {
                url:
                  mode === "invalid"
                    ? "/wrong/master_playlist.m3u8"
                    : prefix + "master_playlist.m3u8",
              },
            }),
          );
        else socket.close();
      },
    },
  });
  const read = (after = start, wait = false) =>
    cameraVideo(
      { url: server.url.origin, token: "test" },
      "camera.fixture",
      after,
      AbortSignal.timeout(4500),
      wait,
    );
  try {
    const video = await read();
    expect(sent).toEqual(["auth", "camera/stream"]);
    expect(video).toEqual({
      start,
      duration: 8000,
      video: Buffer.from("initdata"),
    });
    expect(downloads).toHaveLength(4);
    expect(await read(start + 1)).toBeUndefined();
    expect(downloads).toHaveLength(6);
    mode = "invalid";
    await expect(read()).rejects.toThrow();
    expect(downloads).toHaveLength(6);
    mode = "skew";
    // An ahead-of-time HA host can make an old recording look newly captured.
    await expect(read(start - 1000)).rejects.toThrow();
    expect(downloads.slice(6)).toEqual([
      prefix + "master_playlist.m3u8",
      prefix + "playlist.m3u8",
    ]);
    mode = "redirect";
    await expect(read()).rejects.toThrow();
    expect(downloads).not.toContain("/unexpected");
    mode = "warming";
    sent.length = 0;
    downloads.length = 0;
    expect(await read(start, true)).toEqual(video);
    expect(sent).toEqual(["auth", "camera/stream"]);
    expect(
      downloads.filter((name) => name === prefix + "playlist.m3u8"),
    ).toHaveLength(2);
  } finally {
    server.stop(true);
  }
});
