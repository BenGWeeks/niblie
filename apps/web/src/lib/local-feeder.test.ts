import { expect, test } from "bun:test";
import {
  connectedFeeder,
  feedLink,
  outputResult,
  scheduledOutput,
} from "./local-feeder";
import {
  gramsPerPortion,
  supportsLocalFeeding,
  feederControlNote,
} from "./manual-feed";
test("a working camera never enables the feeder motor", () => {
  const camera = { kind: "camera-feeder", model: "PLAF203" };
  const manual = { kind: "feeder", model: "PLAF103" };
  expect(supportsLocalFeeding(camera)).toBeFalse();
  expect(supportsLocalFeeding({ ...camera, model: "PLAF103" })).toBeFalse();
  expect(supportsLocalFeeding({ ...manual, model: "PLAF203" })).toBeFalse();
  expect(supportsLocalFeeding(manual)).toBeTrue();
  expect(feederControlNote(camera)).toContain("video only");
  expect(feederControlNote(manual)).toBeNull();
});

const baseline = {
  device: "one",
  state: "2026-01-01T07:00:00+00:00",
  type: "grain_dispensed",
  feedType: 2,
  expected: 2,
  actual: 2,
  short: false,
  message: "old",
};
const start = Date.parse("2026-01-01T08:00:00Z");
const next = {
  ...baseline,
  state: "2026-01-01T08:00:04+00:00",
  message: "fresh",
};
const demoBinding = {
  deviceId: "device-id",
  householdId: "household-id",
  homeAssistantDeviceId: "one",
  homeAssistantOrigin: "https://ha.example.invalid",
  maxPortions: 1,
  enabled: false,
};
const checkedAt = new Date(start + 6000).toISOString();
function linkStatus(...rows: (typeof baseline)[]) {
  return feedLink({ now: checkedAt, rows }, demoBinding);
}

test("output diagnostics only describe the paired feeder, even when control is locked", () => {
  const output = linkStatus(
    { ...next, device: "two", actual: 14 },
    {
      ...next,
      feedType: 1,
      message: "private-message",
      actual: 1,
      short: true,
    },
  );
  expect(output).toEqual({
    state: "online",
    checkedAt,
    lastOutput: { at: next.state, summary: "Scheduled · 1 of 2 portions" },
  });
  expect(
    linkStatus({ ...next, actual: 0, short: true }).lastOutput?.summary,
  ).toBe("Manual · 0 of 2 portions");
  expect(linkStatus({ ...next, feedType: 9 }).lastOutput?.summary).toBe(
    "Feeder · 2 portions",
  );
  expect(linkStatus({ ...next, state: "unknown" })).toEqual({
    state: "online",
    checkedAt,
    lastOutput: null,
  });
  expect(linkStatus({ ...next, state: "unavailable" })).toEqual({
    state: "offline",
    checkedAt,
    lastOutput: null,
  });
});

test("missing, duplicate and invalid sensor data cannot invent a report", () => {
  for (const status of [
    linkStatus(),
    linkStatus({ ...next, device: "two" }),
    linkStatus(next, next),
    linkStatus({ ...next, state: "wrong" }),
  ]) {
    expect(status).toEqual({
      state: "unverified",
      checkedAt,
      lastOutput: null,
    });
  }
  for (const patch of [
    { state: "2037-01-01T00:00:00Z" },
    { actual: -1 },
    { actual: 1.25 },
    { expected: 3333 },
    { type: "other" },
  ])
    expect(linkStatus({ ...next, ...patch }).lastOutput).toBeNull();
});

test("only a consistent scheduled output can replace an earlier report", () => {
  const event = { ...next, feedType: 1, deviceTime: start + 4000 };
  const sample = (patch: Record<string, unknown> = {}) =>
    scheduledOutput(
      { now: checkedAt, rows: [{ ...event, ...patch }] },
      demoBinding,
      start + 6000,
    );
  expect(sample()).toMatchObject({ actual: 2, expected: 2 });
  expect(
    sample({ deviceTime: (start + 4000) / 1000, actual: 0, short: true }),
  ).toMatchObject({ actual: 0 });
  expect(sample({ actual: 3 })).toMatchObject({ actual: 3 });
  for (const change of [
    { feedType: 2 },
    { device: "foreign" },
    { message: "" },
    { expected: null },
    { expected: 0 },
    { actual: -1 },
    { short: true },
    { actual: 1, short: false },
    { deviceTime: start - 86400000 },
    { state: "unknown" },
    { state: "unavailable" },
    { state: "2042-01-01T08:00:00Z" },
    { type: "invalid" },
  ])
    expect(sample(change)).toBeUndefined();
  expect(
    scheduledOutput({ now: checkedAt, rows: [event, event] }, demoBinding),
  ).toBeUndefined();
});

test("disabled commands fail locally without reaching Home Assistant", async () => {
  await expect(connectedFeeder(demoBinding)).rejects.toThrow("switched off");
});

const outcome = (patch: Partial<typeof next> & { deviceTime?: unknown }) =>
  outputResult(baseline, { ...next, ...patch }, start, start + 6000, 2);

test("only fresh manual output on the same feeder can report portions", () => {
  expect(outcome({})).toEqual({ status: "reported", reportedPortions: 2 });
  expect(outcome({ actual: 1, short: true })).toEqual({
    status: "short",
    reportedPortions: 1,
  });
  expect(outcome({ actual: 0, short: true })).toEqual({
    status: "failed",
    reportedPortions: 0,
  });
  expect(outcome(baseline)).toBeNull();
});

test("late manual reports accept a current feeder clock in seconds or milliseconds", () => {
  for (const deviceTime of [start + 18000, (start + 18000) / 1000]) {
    const event = {
      ...next,
      deviceTime,
      state: new Date(start + 20429).toISOString(),
    };
    expect(outputResult(baseline, event, start, start + 21000, 2)).toEqual({
      status: "reported",
      reportedPortions: 2,
    });
  }
});

test("stale, scheduled, contradictory and unrelated events cannot confirm a command", () => {
  for (const patch of [
    { state: "2026-01-01T07:59:59Z" },
    { state: "2026-01-01T08:00:10Z" },
    { state: "unknown" },
    { message: "old" },
    { deviceTime: start - 86400000 },
    { deviceTime: start + 86400000 },
    { deviceTime: "invalid" },
    { deviceTime: 0 },
    { message: "" },
    { message: "   " },
    { state: "January 1 2026 08:00:04 GMT" },
    { type: "power_on" },
    { feedType: 1 },
    { device: "two" },
    { actual: 1, short: false },
    { actual: 2, short: true },
    { expected: 1 },
    { actual: 0.5, short: true },
    { actual: 3 },
    { actual: -1, short: true },
  ])
    expect(outcome(patch)).toEqual({
      status: "unknown",
      reportedPortions: null,
    });
});

test("a weighed portion takes precedence over an estimate from counted biscuits", () => {
  const counted = {
    samplePortions: 2,
    samplePieces: 100,
    sampleMilligrams: null,
  };
  expect(gramsPerPortion({ ...counted, sampleMilligrams: 21000 }, 0.2)).toBe(
    10.5,
  );
  expect(gramsPerPortion(counted, 0.2)).toBe(10);
  expect(gramsPerPortion(counted)).toBeNull();
  expect(gramsPerPortion(undefined, 0.25)).toBeNull();
  expect(gramsPerPortion({ ...counted, samplePortions: 0 }, 0.2)).toBeNull();
});
