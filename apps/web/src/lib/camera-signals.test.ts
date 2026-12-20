import { test, expect } from "bun:test";
import {
  currentReplay,
  sensorKind,
  parseCameraSource,
  motionDuring,
} from "./camera-signals";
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
