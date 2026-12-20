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

type Point = { x: number; y: number };

// Use one shared tangent at each reading. Flatten it at turns, and limit
// the slope on uneven intervals so the curve stays between measurements.
export function weightPath(points: Point[]) {
  if (points.length < 2) return "";
  const slopes = points.slice(1).map((p, i) => {
    const dx = p.x - points[i].x;
    return dx > 0 ? (p.y - points[i].y) / dx : 0;
  });
  const tangent = points.map((_, i) => {
    const a = slopes[i - 1] ?? slopes[0];
    const b = slopes[i] ?? slopes[i - 1];
    if (a * b <= 0) return 0;
    return (
      Math.sign(a) *
      Math.min(Math.abs(a + b) / 2, 1.5 * Math.abs(a), 1.5 * Math.abs(b))
    );
  });
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1],
      q = points[i],
      h = (q.x - p.x) / 3;
    if (h <= 0) {
      d += ` L ${q.x} ${q.y}`;
      continue;
    }
    d += ` C ${p.x + h} ${p.y + h * tangent[i - 1]} ${q.x - h} ${q.y - h * tangent[i]} ${q.x} ${q.y}`;
  }
  return d;
}
