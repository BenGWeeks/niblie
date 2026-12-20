import { expect, test } from "bun:test";
import { initialServer, serverOrigin } from "./server-url";
import { cameraMode, identity, swipeDecision } from "./labels";
import { createFormats, validDay } from "./calendar";
import { visiblePreviews } from "./camera-visibility";

test("an unconfigured phone asks for the family server before sign-in", () => {
  expect(initialServer(null, undefined, false)).toBe("");
  expect(initialServer(null, "", false)).toBe("");
  const subnet = [192, 168, 7, 80].join(".");
  const local = `http://${subnet}:3100`;
  expect(initialServer(null, local, false, true)).toBe(local);
  expect(initialServer(null, local, false, false)).toBe("");
  expect(initialServer(local, undefined, false, true)).toBe("");
  expect(
    initialServer(null, `http://${subnet}.example.test`, false, true),
  ).toBe("");
  expect(initialServer(null, "https://pets.example.test/", false)).toBe(
    "https://pets.example.test",
  );
  expect(
    initialServer(
      "https://saved.example.test",
      "https://other.example.test",
      false,
    ),
  ).toBe("https://saved.example.test");
  expect(
    initialServer(
      "http://dev.example.test",
      "https://other.example.test",
      false,
    ),
  ).toBe("");
});
test("server addresses exclude invitations, credentials and production cleartext", () => {
  for (const address of [
    "https://pets.example.test/invite/test-link",
    "https://name@pets.example.test",
    "https://pets.example.test?code=foo",
    "https://pets.example.test#invite",
    "http://dev.example.test:3000",
    "",
  ]) {
    expect(() => serverOrigin(address, false)).toThrow();
  }
  expect(serverOrigin(" pets.example.test ", false)).toBe(
    "https://pets.example.test",
  );
  expect(serverOrigin("http://localhost:3000/", true)).toBe(
    "http://localhost:3000",
  );
});

test("calendar dates survive leap years, offset extremes and daylight saving", () => {
  expect(validDay("2026-02-29")).toBe(false);
  expect(validDay("2024-02-29")).toBe(true);
  const now = new Date("2026-05-01T01:00:00Z");
  for (const timeZone of [
    "Europe/London",
    "America/Los_Angeles",
    "Pacific/Kiritimati",
    "Asia/Kathmandu",
  ]) {
    const formats = createFormats({ timeZone, dateFormat: "iso", clock: "24" });
    for (const day of ["2025-11-02", "2026-03-29", "2026-04-02"]) {
      expect(formats.date(formats.measurement(day, now))).toBe(day);
    }
    expect(() => formats.measurement("2026-05-02", now)).toThrow();
  }
});
test("date-only values ignore the clock and time zone", () => {
  const f = createFormats({
    timeZone: "America/New_York",
    dateFormat: "uk",
    clock: "24",
  });
  expect(f.date("2026-01-01")).toBe("01/01/2026");
  expect(f.dateTime("2026-01-01T01:00:00Z")).toBe("31/12/2025, 20:00");
});
test("camera capabilities are independent of the device thumbnail", () => {
  expect(cameraMode({ kind: "camera", homeAssistantEntityId: "demo" })).toBe(
    "snapshot",
  );
  expect(cameraMode({ kind: "camera-feeder", streamKey: "demo" })).toBe("live");
  expect(
    cameraMode({ kind: "camera", streamKey: "demo", enabled: false }),
  ).toBeNull();
  expect(cameraMode({ kind: "fountain" })).toBeNull();
});
test("previews play only where their video overlaps the viewport", () => {
  const layouts = new Map([
    ["feeder", { cardTop: 12, offset: 8, height: 180 }],
    ["door", { cardTop: 392, offset: 8, height: 180 }],
    ["unmeasured", { cardTop: 118 }],
  ]);
  expect(visiblePreviews(layouts, 0, 0)).toEqual([]);
  expect(visiblePreviews(layouts, 0, 400)).toEqual(["feeder"]);
  expect(visiblePreviews(layouts, 100, 400)).toEqual(["feeder", "door"]);
  expect(visiblePreviews(layouts, 200, 400)).toEqual(["door"]);
  expect(visiblePreviews(layouts, 580, 400)).toEqual([]);
  // Expanding activity pushes the second camera below the screen.
  layouts.set("door", { cardTop: 1100, offset: 8, height: 180 });
  expect(visiblePreviews(layouts, 200, 400)).toEqual([]);
  expect(visiblePreviews(layouts, 0, 1500)).toEqual(["feeder", "door"]);
});
test("all reviewed labels take precedence over unconfirmed matches", () => {
  const suggestion = {
    recognition: {
      status: "matched",
      referenceVersion: "v1",
      matches: [{ petId: "a" }, { petId: "b" }],
    },
  };
  expect(identity(suggestion).expectedGuess).toEqual({
    version: "v1",
    petIds: ["a", "b"],
  });
  expect(identity({ ...suggestion, petIds: ["c", "d"] }).ids).toEqual([
    "c",
    "d",
  ]);
  expect(identity({ ...suggestion, petId: "c" }).expectedGuess).toBeUndefined();
  expect(
    identity({ ...suggestion, identityReviewedAt: "2026-01-01" }).ids,
  ).toEqual([]);
  expect(identity({ ...suggestion, animalReview: "none" }).status).toBe(
    "No animals",
  );
});
test("only long, clearly horizontal swipes change a review", () => {
  expect(swipeDecision(99, 2)).toBeNull();
  expect(swipeDecision(140, 90)).toBeNull();
  expect(swipeDecision(125, 2)).toBe("confirm");
  expect(swipeDecision(-125, 2)).toBe("reject");
});

test("schedule clocks preserve the reported hour without timezone conversion", () => {
  const f = createFormats({
    timeZone: "Asia/Tokyo",
    dateFormat: "us",
    clock: "12",
  });
  expect(f.wallTime("00:15")).toBe("12:15 am");
  expect(f.wallTime("12:30")).toBe("12:30 pm");
  expect(f.wallTime("22:15")).toBe("10:15 pm");
});
