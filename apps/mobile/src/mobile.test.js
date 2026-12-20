import { adjust, anchor, fit, visibleOutline, zoomBox } from "./media-zoom";
import { expect, test } from "bun:test";
import { initialServer, serverOrigin } from "./server-url";
import { cameraMode, identity } from "./labels";
import { swipeDecision, swipeProgress } from "../../web/src/lib/still-review";
import { createFormats, validDay } from "./calendar";
import { weightPlot, weightPath } from "./weight-plot";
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
  expect(swipeDecision(99, 2, 360)).toBeNull();
  expect(swipeDecision(140, 90, 360)).toBeNull();
  expect(swipeDecision(125, 2, 360)).toBe("confirm");
  expect(swipeDecision(-125, 2, 360)).toBe("reject");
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

test("a horizontal drag clears a measured photo before reaching the phone edge", () => {
  for (const width of [216, 320, 390, 540, 840]) {
    for (const sign of [-1, 1]) {
      const distance = sign * (width / 2 - 6);
      expect(swipeProgress(distance, 4, width)).toBe(sign);
      expect(swipeProgress(sign * width, 3, width)).toBe(sign);
      expect(swipeProgress(sign * width * 0.23, 2, width)).toBeCloseTo(
        sign * 0.5,
      );
      expect(swipeDecision(distance, 4, width)).toBe(
        sign < 0 ? "reject" : "confirm",
      );
      expect(swipeDecision(sign * 40, 0, width)).toBeNull();
      expect(swipeProgress(distance, distance, width)).toBe(0);
      expect(swipeDecision(distance, distance, width)).toBeNull();
    }
  }
  expect(swipeDecision(200, 0, 0)).toBeNull();
  expect(swipeProgress(NaN, 0, 390)).toBe(0);
});

test("weight charts keep one reading on the target and space later readings by date", () => {
  const w = (day, grams) => ({
    id: String(day),
    measuredAt: "2026-02-" + String(day).padStart(2, "0") + "T12:00:00Z",
    grams,
  });
  expect(weightPlot([], 5000)).toBeNull();
  const single = weightPlot([w(1, 5200)], 5200);
  expect(single.points).toHaveLength(1);
  expect(single.points[0].x).toBe(0.5);
  expect(single.points[0].y).toBe(single.target.y);
  const series = weightPlot([w(5, 2800), w(1, 3000), w(2, 3100)], 4000);
  expect(series.points.map((p) => p.x)).toEqual([0, 0.25, 1]);
  expect(series.last.grams).toBe(2800);
  expect(series.target.y).toBeLessThan(series.points[1].y);
  expect(series.lower).toBeGreaterThanOrEqual(0);
  expect(
    weightPlot([w(3, 1), w(3, 1)]).points.every(
      (p) => p.x === 0.5 && Number.isFinite(p.y),
    ),
  ).toBe(true);
});

test("panning a full camera frame cannot drag the picture out of the card", () => {
  const photo = { left: "0%", top: "30%", width: "100%", height: "40%" };
  const start = { x: 0.5, y: 0.5, span: 100, count: 2, zoom: fit };
  for (const y of [-1, 2]) {
    const zoom = adjust(start, { ...start, span: 200, y }, photo);
    expect(parseFloat(zoomBox(photo, zoom).top)).toBeCloseTo(10);
    const closer = adjust(start, { ...start, span: 400, y }, photo);
    const frame = zoomBox(photo, closer);
    expect(parseFloat(frame.top)).toBeCloseTo(y < 0 ? -60 : 0);
    expect(parseFloat(frame.height)).toBeCloseTo(160);
  }
});

test("two fingers keep the detail under their centre and pan only inside the image", () => {
  const size = { width: 360, height: 420 };
  const point = (locationX, locationY) => ({ locationX, locationY });
  const from = anchor([point(90, 168), point(180, 168)], size, fit);
  const to = anchor([point(45, 168), point(225, 168)], size, fit);
  const zoom = adjust(from, to);
  expect(zoom.scale).toBe(2);
  expect(zoom.x + zoom.scale * 0.375).toBeCloseTo(0.375);
  expect(zoom.y + zoom.scale * 0.4).toBeCloseTo(0.4);
  const start = anchor([point(160, 110)], size, zoom);
  expect(adjust(start, anchor([point(-500, 800)], size, zoom))).toEqual({
    x: -1,
    y: 0,
    scale: 2,
  });
  expect(adjust(start, to)).toEqual(zoom);
  expect(
    adjust(from, anchor([point(-500, 0), point(560, 350)], size, fit)).scale,
  ).toBe(4);
  expect(adjust({ ...to, zoom }, from)).toEqual(fit);
  expect(anchor([], size, zoom)).toBeUndefined();
  expect(anchor([point(15, 1)], { width: 0, height: 0 }, zoom)).toBeUndefined();
});
test("zoom moves both the outline and the photo without scaling the stroke", () => {
  const photo = { left: "0%", top: "0%", width: "100%", height: "100%" };
  const rect = { left: "25%", top: "30%", width: "40%", height: "35%" };
  const zoom = { scale: 2, x: -0.3, y: -0.4 };
  expect(zoomBox(photo, zoom)).toEqual({
    left: "-30%",
    top: "-40%",
    width: "200%",
    height: "200%",
  });
  expect(zoomBox(rect, zoom)).toEqual({
    left: "20%",
    top: "20%",
    width: "80%",
    height: "70%",
  });
  expect(zoomBox(rect, fit)).toEqual(rect);
  expect(visibleOutline(rect, { x: -1, y: -1, scale: 4 })).toEqual({
    left: "0%",
    top: "20%",
    width: "100%",
    height: "80%",
  });
  expect(visibleOutline(rect, { x: -3, y: 0, scale: 4 })).toBeUndefined();
});

test("weight curves pass through each weigh-in without inventing a peak or dip", () => {
  const data = [
    { x: 0, y: 8 },
    { x: 1, y: 1 },
    { x: 30, y: 3 },
    { x: 33, y: 3 },
    { x: 39, y: 9 },
    { x: 44, y: 12 },
  ];
  expect(weightPath([])).toBe("");
  expect(weightPath(data.slice(0, 1))).toBe("");
  expect(
    weightPath([
      { x: 2, y: 3 },
      { x: 2, y: 6 },
    ]),
  ).toBe("M 2 3 L 2 6");
  const [start, ...segments] = weightPath(data).split(" C ");
  expect(start).toBe("M 0 8");
  expect(segments).toHaveLength(data.length - 1);
  const parts = segments.map((s) => s.split(" ").map(Number));
  for (const [i, [a, b, c, d, x, y]] of parts.entries()) {
    const p = data[i];
    expect({ x, y }).toEqual(data[i + 1]);
    expect(a).toBeGreaterThan(p.x);
    expect(c).toBeGreaterThan(a);
    expect(c).toBeLessThan(x);
    for (const height of [b, d]) {
      expect(height).toBeGreaterThanOrEqual(Math.min(p.y, y));
      expect(height).toBeLessThanOrEqual(Math.max(p.y, y));
    }
    if (i) {
      const [, , u, v] = parts[i - 1];
      expect((b - p.y) / (a - p.x)).toBeCloseTo((p.y - v) / (p.x - u));
    }
  }
  expect(parts[0][3]).toBe(1);
  expect(parts[1][1]).toBe(1);
});
