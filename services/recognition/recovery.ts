import type { Detection, Preview } from "./matching";

function area([x, y, r, b]: number[]) {
  return (r - x) * (b - y);
}
function overlap([x, y, r, b]: number[], [l, t, u, v]: number[]) {
  return (
    Math.max(0, Math.min(r, u) - Math.max(x, l)) *
    Math.max(0, Math.min(b, v) - Math.max(y, t))
  );
}

// A merged detection can contain two smaller detections. Keep the two
// independent detections, never invent coordinates by halving a box.
export function clearSubjects(
  frame: Detection[],
  skipped: Preview[],
  phase: Preview["phase"],
  index: number,
) {
  const candidates = frame.filter(
    (d) =>
      d.clear === true &&
      d.detectionScore >= 0.5 &&
      !skipped.some(
        (s) =>
          s.phase === phase &&
          s.frame === index &&
          overlap(s.box, d.box) / Math.max(area(s.box), area(d.box)) > 0.65,
      ),
  );
  const separate = candidates.filter(
    (d) =>
      !frame.some(
        (o) =>
          o !== d &&
          area(o.box) < area(d.box) * 0.75 &&
          overlap(o.box, d.box) > area(o.box) * 0.8,
      ),
  );
  return separate.filter(
    (d) =>
      !separate.some(
        (o) =>
          o !== d &&
          overlap(o.box, d.box) > 0.15 * Math.min(area(o.box), area(d.box)),
      ),
  );
}
