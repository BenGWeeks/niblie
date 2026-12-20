export type Reading = { id: string; grams: number; measuredAt: string };

// Space readings by elapsed time. A single weigh-in has no implied trend.
export function weightPlot(weights: Reading[], target?: number | null) {
  const readings = weights
    .map((w) => ({ ...w, time: Date.parse(w.measuredAt) }))
    .filter(
      (w) => Number.isFinite(w.time) && Number.isFinite(w.grams) && w.grams > 0,
    )
    .sort((a, b) => a.time - b.time);
  if (!readings.length) return null;
  const first = readings[0],
    last = readings[readings.length - 1];
  const goal = target && Number.isFinite(target) && target > 0 ? target : null;
  let lo = goal ?? first.grams,
    hi = lo;
  for (const w of readings) {
    lo = Math.min(lo, w.grams);
    hi = Math.max(hi, w.grams);
  }
  const margin = Math.max((hi - lo) * 0.14, hi * 0.04, 1);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(margin)));
  const lower = Math.max(0, Math.floor((lo - margin) / step) * step);
  const upper = Math.ceil((hi + margin) / step) * step;
  const y = (grams: number) => (upper - grams) / (upper - lower);
  return {
    first,
    last,
    lower,
    upper,
    target: goal === null ? null : { grams: goal, y: y(goal) },
    points: readings.map((w) => ({
      ...w,
      x:
        first.time === last.time
          ? 0.5
          : (w.time - first.time) / (last.time - first.time),
      y: y(w.grams),
    })),
  };
}
