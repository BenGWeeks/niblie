import { expect, test } from "bun:test";
import { latestScheduledReport } from "./scheduled-feeds";
import { saveOnContention, sqliteCode } from "./db";

const device = { id: "one", name: "Kitchen" };
const savedFailure = {
  latestFeed: { time: "08:00", status: "failed" as const },
  capturedAt: "2026-02-10T08:05:00Z",
};
const observed = {
  reportedAt: new Date("2026-02-11T08:00:10Z"),
  expected: 2,
  actual: 1,
};

test("newer scheduled results take precedence while the schedule snapshot keeps its original date", () => {
  const result = latestScheduledReport(device, savedFailure, observed);
  expect(result).toMatchObject({
    name: "Kitchen",
    status: "failed",
    capturedAt: "2026-02-11T08:00:10.000Z",
    output: {
      actual: 1,
      expected: 2,
      summary: "Short scheduled feed · 1 of 2 portions",
    },
  });
  expect(savedFailure.capturedAt).toBe("2026-02-10T08:05:00Z");
  expect(
    latestScheduledReport(device, savedFailure, { ...observed, actual: 2 })
      ?.status,
  ).toBe("success");
  const older = {
    ...observed,
    reportedAt: new Date("2026-02-09T08:00:10Z"),
    actual: 2,
  };
  expect(latestScheduledReport(device, savedFailure, older)).toEqual({
    deviceId: device.id,
    name: device.name,
    ...savedFailure.latestFeed,
    capturedAt: savedFailure.capturedAt,
  });
  expect(latestScheduledReport(device, {})).toBeUndefined();
});

test("warnings distinguish no output and extra portions", () => {
  for (const [actual, word] of [
    [0, "no portions"],
    [3, "Extra food"],
  ] as const) {
    const report = latestScheduledReport(device, {}, { ...observed, actual });
    expect(report?.status).toBe("failed");
    expect(report?.output?.summary).toContain(word);
  }
});

test("the write helper retries only a database lock and never logs query data", async () => {
  const locked = new Error("query and parameters", {
    cause: Object.assign(new Error(), { code: "SQLITE_BUSY" }),
  });
  expect(sqliteCode(locked)).toBe("SQLITE_BUSY");
  let calls = 0;
  const result = await saveOnContention(async () => {
    if (++calls === 1) throw locked;
    return "saved";
  });
  expect(result).toBe("saved");
  expect(calls).toBe(2);
  const permanent = Object.assign(new Error("write failed"), {
    code: "SQLITE_READONLY",
  });
  await expect(
    saveOnContention(async () => {
      calls++;
      throw permanent;
    }),
  ).rejects.toBe(permanent);
  expect(calls).toBe(3);
});
