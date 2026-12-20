import { expect, test } from "bun:test";
import {
  clockInput,
  follow,
  sameFollows,
  preferenceBody,
} from "./notification-settings";
import { selectedKinds, setKind } from "../../web/src/lib/camera-events";
import { quietNow } from "../../web/src/lib/feed-alerts";

const saved = {
  newMoments: false,
  needsReview: true,
  deviceOffline: true,
  feedingProblem: true,
  lowWater: false,
  quietHours: true,
  quietStart: "22:00",
  quietEnd: "07:00",
  timeZone: "Europe/London",
};

test("camera follows keep filters while editing pets and uncheck when the final type is off", () => {
  const options = {
    deviceIds: ["porch"],
    petIds: [],
    cameraTypes: { porch: ["person", "animal"] },
  };
  const narrower = setKind(options, "porch", "animal", false);
  expect(sameFollows(options, narrower)).toBe(false);
  expect(selectedKinds(follow(narrower, "petIds", "a", true), "porch")).toEqual(
    ["person"],
  );
  expect(setKind(narrower, "porch", "person", false).deviceIds).toEqual([]);
  expect(selectedKinds(options, "porch")).toEqual(["person", "animal"]);
});
test("phone follows contain only unique pet and camera IDs, without changing the saved choices", () => {
  const snapshot = {
    petIds: ["a"],
    deviceIds: ["view"],
    pets: [],
    devices: [],
  };
  const first = follow(snapshot, "petIds", "b", true);
  expect(follow(first, "petIds", "b", true)).toEqual({
    petIds: ["a", "b"],
    deviceIds: ["view"],
  });
  const next = follow(first, "deviceIds", "view", false);
  expect(next).toEqual({ petIds: ["a", "b"], deviceIds: [] });
  expect(sameFollows(next, snapshot)).toBe(false);
  expect(sameFollows(first, { petIds: ["b", "a"], deviceIds: ["view"] })).toBe(
    true,
  );
  expect(snapshot.petIds).toEqual(["a"]);
  expect(snapshot.deviceIds).toEqual(["view"]);
});
test("phone account updates preserve every hidden preference, even with delivery off", () => {
  const body = preferenceBody(saved, {
    ...saved,
    feedingProblem: false,
    lowWater: true,
    needsReview: false,
  });
  expect(body).toEqual({ ...saved, feedingProblem: false });
  expect(saved.feedingProblem).toBe(true);
});
test("quiet hours accept a number pad, trim the zone and cross midnight in that zone", () => {
  expect(clockInput("2")).toBe("2");
  expect(clockInput("23")).toBe("23");
  expect(clockInput("23:1")).toBe("23:1");
  expect(clockInput("2315")).toBe("23:15");
  const body = preferenceBody(saved, {
    ...saved,
    quietStart: "23:15",
    quietEnd: "06:30",
    timeZone: " Europe/London ",
  });
  expect(body.timeZone).toBe("Europe/London");
  expect(quietNow(body, new Date("2026-06-01T22:14:00Z"))).toBe(false);
  expect(quietNow(body, new Date("2026-06-01T22:15:00Z"))).toBe(true);
  expect(quietNow(body, new Date("2026-06-02T04:00:00Z"))).toBe(true);
  expect(quietNow(body, new Date("2026-06-02T05:30:00Z"))).toBe(false);
});
test("invalid and equal times cannot be saved, but switching off keeps the saved schedule", () => {
  for (const change of [
    { quietStart: "24:00" },
    { quietEnd: "05:60" },
    { quietEnd: "22:00" },
    { quietEnd: "1" },
    { timeZone: "missing/test" },
    { timeZone: " " },
  ]) {
    expect(() => preferenceBody(saved, { ...saved, ...change })).toThrow();
    expect(
      preferenceBody(saved, { ...saved, ...change, quietHours: false }),
    ).toEqual({ ...saved, quietHours: false });
  }
});
