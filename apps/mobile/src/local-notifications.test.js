import { expect, test } from "bun:test";
import {
  nextPhone,
  freshCameraEvent,
  parseRegistration,
  startPhone,
} from "./local-notifications-state";
const origin = "https://sample.example.test";
const opaque = (n) => n.toString(16).padStart(32, "0");
const event = (id, at, kind = "activity") => ({ id: opaque(id), at, kind });
const first = {
  scope: opaque(1),
  quiet: false,
  enabled: true,
  now: 1000,
  events: [event(10, 900)],
};
const saved = startPhone(origin, first);
const update = (changes, state = saved) =>
  nextPhone(state, origin, { ...first, now: 2000, ...changes });

test("local delivery starts off and stores only scoped opt-in metadata", () => {
  for (const raw of [
    null,
    "",
    "{}",
    "garbage",
    JSON.stringify({ ...saved, scope: "not-opaque" }),
    JSON.stringify({ ...saved, seen: ["not-opaque"] }),
  ])
    expect(parseRegistration(raw)).toBeNull();
  expect(saved).toEqual({
    server: origin,
    scope: first.scope,
    after: 1000,
    seen: [opaque(10)],
  });
  expect(parseRegistration(JSON.stringify(saved))).toEqual(saved);
  expect(
    update({ events: [event(10, 900), event(11, 999), event(12, 1000)] })
      .notify,
  ).toBe(false);
});
test("different server, household or session and disabled delivery revoke the prior consent", () => {
  expect(nextPhone(saved, "https://another.example.test", first)).toBeNull();
  expect(update({ scope: opaque(2) })).toBeNull();
  expect(update({ enabled: false })).toBeNull();
});
test("one generic notification per refresh, including late arrivals, no duplicates on retry", () => {
  const fresh = [event(12, 1900), event(11, 1750, "feeding")];
  const batch = update({ events: fresh });
  expect(batch.notify).toBe(true);
  expect(update({ events: fresh }, batch.registration).notify).toBe(false);
  expect(
    update({ now: 3000, events: [event(12, 2500)] }, batch.registration).notify,
  ).toBe(false);
  const late = update(
    { now: 3000, events: [event(13, 1300)] },
    batch.registration,
  );
  expect(late.notify).toBe(true);
  expect(late.registration.after).toBe(1000);
  expect(update({ now: 4000, events: fresh }, late.registration).notify).toBe(
    false,
  );
});
test("camera taps choose the newest unseen activity and respect feeding priority", () => {
  const a = { ...event(11, 1200), tap: opaque(50) };
  const b = { ...event(12, 1400), tap: opaque(51) };
  const batch = update({ events: [a, b] });
  expect(batch.tap).toBe(b.tap);
  expect(update({ events: [b] }, batch.registration).tap).toBeUndefined();
  expect(
    update({ events: [a, event(13, 1300, "feeding")] }).tap,
  ).toBeUndefined();
  expect(update({ events: [b], quiet: true }).tap).toBeUndefined();
  expect(() =>
    update({ events: [{ ...a, tap: "https://invalid.test/" }] }),
  ).toThrow();
});
test("only fresh camera alerts go live, with age measured by the server", () => {
  const at = new Date(1000).toISOString();
  expect(freshCameraEvent(at, 120999)).toBe(true);
  expect(freshCameraEvent(at, 120999, 1)).toBe(false);
  expect(freshCameraEvent(at, 999)).toBe(false);
  expect(freshCameraEvent("invalid", 0)).toBe(false);
});
test("quiet time advances the lower bound even when server-side filtering hides all events", () => {
  const quiet = update({ quiet: true, events: [] });
  expect(quiet.notify).toBe(false);
  expect(quiet.registration.after).toBe(2000);
  const morning = update(
    { now: 3000, events: [event(11, 1800)] },
    quiet.registration,
  );
  expect(morning.notify).toBe(false);
  expect(
    update({ now: 4000, events: [event(12, 3001)] }, morning.registration)
      .notify,
  ).toBe(true);
});
test("opt-in state stays bounded and rejects malformed responses", () => {
  const events = Array.from({ length: 24 }, (_, i) => event(20 + i, 1999 - i));
  const registration = update({ events }).registration;
  expect(registration.seen.length).toBe(24);
  expect(JSON.stringify(registration).length).toBeLessThan(1500);
  expect(() => update({ events: [...events, ...events] })).toThrow();
  expect(() => update({ events: [{ ...events[0], id: "bad" }] })).toThrow();
  expect(() => update({ quiet: undefined })).toThrow();
  expect(() => update({ now: NaN })).toThrow();
});
