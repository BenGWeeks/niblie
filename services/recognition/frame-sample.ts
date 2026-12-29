// Twelve additional positions on a 48-frame grid. Focus on entry and exit
// without losing turns mid-visit. Shared with the still timestamp renderer.
export const detailPositions = [
  0, 2, 4, 6, 11, 19, 28, 36, 41, 43, 45, 47,
] as const;

// The review must show the exact sampled frame that supported the match.
export function sampleFilter(
  duration: number,
  count: number,
  phase: "start" | "middle" | "detail",
) {
  if (
    !Number.isFinite(duration) ||
    duration < 1 ||
    duration > 86400 ||
    !Number.isInteger(count) ||
    count < 6 ||
    count > 12
  )
    throw Error("Invalid sampling interval.");
  if (phase === "detail") {
    if (count !== detailPositions.length) throw Error("Invalid detail sample.");
    const select = detailPositions.map((i) => "eq(n," + i + ")").join("+");
    // Reset output timestamps so FFmpeg cannot duplicate skipped frames.
    return `fps=48/${duration},select='${select}',setpts=N,scale=960:-2`;
  }
  const step = Math.max(0.5, duration / count);
  const offset =
    phase === "start"
      ? `tpad=start_duration=${step / 2}:start_mode=clone,`
      : "";
  return `${offset}fps=1/${step},scale=960:-2`;
}
