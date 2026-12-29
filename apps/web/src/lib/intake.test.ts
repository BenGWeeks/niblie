import { expect, test } from "bun:test";
import { dailyGuide, intakeDays, chartMax, displayRange } from "./intake";
test("adult guide depends on confirmed activity, measured weight and food energy", () => {
  const plan = { activity: "lower", adult: true, foodId: "a" } as const;
  expect(dailyGuide("Cat", 4000, plan, 400)).toBe(47);
  expect(dailyGuide("Cat", 4000, { ...plan, activity: "regular" }, 400)).toBe(
    63,
  );
  expect(dailyGuide("Dog", 16000, plan, 400)).toBe(190);
  expect(dailyGuide("Goat", 16000, plan, 400)).toBeNull();
  expect(dailyGuide("Cat", 4000, plan)).toBeNull();
  expect(dailyGuide("Dog", null, plan, 400)).toBeNull();
  expect(dailyGuide("Goat", null, { manual: 200 })).toBe(200);
});
test("seven local days exclude stale labels, missing data, future clips and other animals", () => {
  const now = new Date("2026-03-29T23:45Z");
  const clip = {
    identityReviewedAt: new Date(10),
    petId: "a",
    petIds: ["a", "b"],
    animalReview: "animals",
    startedAt: new Date("2026-03-29T23:15Z"),
    bowlEstimates: {
      reviewed: 10,
      portions: [
        { pet: "a", low: 2, high: 3 },
        { pet: "b", low: 7, high: 10 },
      ],
    },
  };
  const days = intakeDays(
    [
      clip,
      { ...clip, startedAt: new Date("2026-03-29T22:15Z") },
      { ...clip, identityReviewedAt: new Date(9) },
      { ...clip, startedAt: new Date(+now + 1) },
      { ...clip, petIds: ["b"] },
    ],
    "a",
    "Europe/London",
    now,
  );
  expect(days).toHaveLength(7);
  expect(days[6]).toEqual({
    day: "2026-03-30",
    low: 2,
    high: 3,
    visits: [{ time: "00:15", low: 2, high: 3, provisional: false }],
  });
  expect(displayRange(days[5])).toBe("2–3");
  expect(displayRange(days[0])).toBe("—");
  expect(
    chartMax({ days, target: 45, plan: null, foods: [], weight: null }),
  ).toBeGreaterThan(45);
});

test("a stack combines adjacent clips, preserves three distinct visits and flags a starter rate", () => {
  const clips = [18, 6, 12, 6.025].map((hour) => ({
    startedAt: new Date(Date.parse("2026-01-01T00:00Z") + hour * 3600000),
    identityReviewedAt: new Date(1),
    petIds: ["p"],
    petId: "p",
    animalReview: "animals",
    bowlEstimates: {
      reviewed: 1,
      portions: [
        {
          pet: "p",
          low: 3,
          high: 5,
          method: hour === 12 ? "starter" : "counted",
        },
      ],
    },
  }));
  const day = intakeDays(clips, "p", "UTC", new Date("2026-01-01T23:00Z"))[6];
  expect(day.visits.map((v) => v.time)).toEqual(["06:00", "12:00", "18:00"]);
  expect(day.visits.map((v) => v.low)).toEqual([6, 3, 3]);
  expect(day.provisional).toBe(true);
  expect(displayRange(day)).toBe("12–20");
});
