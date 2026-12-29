import { calendarDay } from "./calendar-day";

export type Plan =
  | { manual: number }
  | { activity: "lower" | "regular"; foodId: string; adult: true };
export type Sample = {
  reviewed: number;
  portions: { pet: string; low: number; high: number; method?: string }[];
};
export type IntakeDay = {
  day: string;
  low: number | null;
  high: number | null;
  visits: { time: string; low: number; high: number; provisional: boolean }[];
  provisional?: boolean;
};
export type Intake = {
  days: IntakeDay[];
  target: number | null;
  plan: Plan | null;
  weight: number | null;
  foods: { id: string; name: string; energy: number }[];
};

// FEDIAF Nutritional Guidelines 2025, pages 55 and 57. Maintenance starting points only.
export function dailyGuide(
  species: string,
  weight: number | null,
  plan: Plan | null,
  energy?: number,
) {
  if (!plan) return null;
  if ("manual" in plan) return plan.manual;
  if (!plan.adult || !weight || weight <= 0 || !energy || energy <= 0)
    return null;
  const cat = species.toLowerCase() === "cat";
  if (!cat && species.toLowerCase() !== "dog") return null;
  const lower = plan.activity === "lower";
  const kcal = cat
    ? (lower ? 75 : 100) * (weight / 1000) ** 0.67
    : (lower ? 95 : 110) * (weight / 1000) ** 0.75;
  const grams = Math.round((kcal * 100) / energy);
  return grams > 0 && Number.isFinite(grams) ? grams : null;
}

type Clip = {
  startedAt: Date;
  identityReviewedAt: Date | null;
  bowlEstimates: Sample | null;
  petIds: string[];
  petId: string | null;
  animalReview: string;
};
export function intakeDays(
  clips: Clip[],
  pet: string,
  zone: string,
  now: Date,
) {
  const today = calendarDay(now, zone);
  const days: IntakeDay[] = Array.from({ length: 7 }, (_, i) => ({
    day: new Date(Date.parse(today) + (i - 6) * 86400000)
      .toISOString()
      .slice(0, 10),
    low: null,
    high: null,
    visits: [],
  }));
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
    hourCycle: "h23",
  });
  let last = -Infinity;
  for (const clip of [...clips].sort((a, b) => +a.startedAt - +b.startedAt)) {
    const sample = clip.bowlEstimates;
    if (
      !sample ||
      !clip.identityReviewedAt ||
      sample.reviewed !== clip.identityReviewedAt.getTime() ||
      clip.animalReview !== "animals" ||
      clip.startedAt > now
    )
      continue;
    if (!(clip.petIds.length ? clip.petIds : [clip.petId]).includes(pet))
      continue;
    const day = days.find((d) => d.day === calendarDay(clip.startedAt, zone));
    if (!day) continue;
    const estimates = sample.portions.filter(
      (x) =>
        x.pet === pet &&
        Number.isFinite(x.low) &&
        Number.isFinite(x.high) &&
        x.low > 0 &&
        x.high >= x.low,
    );
    if (!estimates.length) continue;
    if (!day.visits.length || +clip.startedAt - last > 120000)
      day.visits.push({
        time: clock.format(clip.startedAt),
        low: 0,
        high: 0,
        provisional: false,
      });
    last = +clip.startedAt;
    const visit = day.visits[day.visits.length - 1];
    if (estimates.some((x) => x.method === "starter")) day.provisional = true;
    for (const x of estimates) {
      visit.low += x.low;
      visit.high += x.high;
      if (x.method === "starter") visit.provisional = true;
      day.low = (day.low ?? 0) + x.low;
      day.high = (day.high ?? 0) + x.high;
    }
  }
  return days;
}
export function displayRange(d: Pick<IntakeDay, "low" | "high">) {
  if (d.low === null || d.high === null) return "—";
  const lo = Math.floor(d.low * 10 + 1e-8) / 10,
    hi = Math.ceil(d.high * 10 - 1e-8) / 10;
  return lo === hi ? String(lo) : lo + "–" + hi;
}
export function chartMax(data: Intake) {
  const peak = Math.max(
    1,
    data.target ?? 0,
    ...data.days.map((d) => d.high ?? 0),
  );
  return Math.ceil((peak * 1.1) / 4) * 4;
}
