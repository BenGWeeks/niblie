import { expect, test } from "bun:test";
import { nextFailures, quietNow } from "./feed-alerts";
import { feedAlertId } from "./feed-banners";
import { notificationInput } from "./notification-preferences";
const now = new Date("2026-01-28T08:05:00Z");
const since = new Date("2026-01-28T07:00:00Z");
const report = {
  deviceId: "one",
  name: "Kitchen",
  time: "08:00",
  status: "failed" as const,
  capturedAt: "2026-01-28T08:01:00Z",
};

test("old snapshots, first registration and repeated failures do not send a push", () => {
  expect(nextFailures([report], {}, now, now).failures).toEqual([]);
  expect(
    nextFailures([{ ...report, capturedAt: null }], {}, since, now).failures,
  ).toEqual([]);
  const first = nextFailures([report], {}, since, now);
  expect(first.failures).toEqual([report]);
  expect(
    nextFailures(
      [{ ...report, capturedAt: now.toISOString() }],
      first.seen,
      since,
      now,
    ).failures,
  ).toEqual([]);
  const recovered = nextFailures(
    [{ ...report, status: "success" }],
    first.seen,
    since,
    now,
  );
  expect(nextFailures([report], recovered.seen, since, now).failures).toEqual([
    report,
  ]);
});

test("manual checks are deduplicated independently of saved schedule failures", () => {
  const check = {
    id: "req",
    deviceId: report.deviceId,
    name: report.name,
    requestedAt: report.capturedAt,
    summary: "Delivery unconfirmed",
  };
  const first = nextFailures([report, check], {}, since, now);
  expect(first.failures).toEqual([report, check]);
  const again = nextFailures(
    [{ ...report, status: "success" }, check],
    first.seen,
    since,
    now,
  );
  expect(again.failures).toEqual([]);
  const second = { ...check, id: "another" };
  expect(nextFailures([second], again.seen, since, now).failures).toEqual([
    second,
  ]);
});

test("two genuine scheduled failures at the same hour on different days each alert once", () => {
  const live = {
    ...report,
    output: { expected: 2, actual: 1, summary: "Short scheduled feed" },
  };
  const first = nextFailures([live], {}, since, now);
  expect(first.failures).toHaveLength(1);
  expect(nextFailures([live], first.seen, since, now).failures).toHaveLength(0);
  const next = { ...live, capturedAt: "2026-01-29T08:01:00Z" };
  expect(
    nextFailures([next], first.seen, since, new Date("2026-01-29T08:05:00Z"))
      .failures,
  ).toEqual([next]);
});

test("dismissals follow one receipt and new evidence brings an alert back", () => {
  const check = {
    deviceId: report.deviceId,
    name: report.name,
    id: "first",
    requestedAt: report.capturedAt,
    summary: "Empty hopper test · cycle unconfirmed",
  };
  const id = feedAlertId(check);
  expect(feedAlertId({ ...check, name: "Renamed" })).toBe(id);
  expect(feedAlertId({ ...check, id: "second" })).not.toBe(id);
  expect(
    feedAlertId({
      ...check,
      summary: "Empty hopper test · 1 cycle reported late",
    }),
  ).not.toBe(id);
  expect(feedAlertId(report)).not.toBe(id);
  expect(feedAlertId({ ...report, name: "Renamed" })).toBe(feedAlertId(report));
  expect(feedAlertId({ ...report, deviceId: "two" })).not.toBe(
    feedAlertId(report),
  );
  expect(
    feedAlertId({ ...report, capturedAt: "2026-01-29T08:01:00Z" }),
  ).not.toBe(feedAlertId(report));
});

test("quiet hours respect local time overnight", () => {
  const prefs = notificationInput.parse({ timeZone: "America/New_York" });
  expect(quietNow(prefs, now)).toBe(true);
  expect(quietNow(prefs, new Date("2026-01-28T12:00:00Z"))).toBe(false);
  expect(quietNow({ ...prefs, quietHours: false }, now)).toBe(false);
});
