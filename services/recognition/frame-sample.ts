// The review must show the exact sampled frame that supported the match.
export function sampleFilter(
  duration: number,
  count: number,
  phase: "start" | "middle",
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
  const step = Math.max(0.5, duration / count);
  const offset =
    phase === "start"
      ? `tpad=start_duration=${step / 2}:start_mode=clone,`
      : "";
  return `${offset}fps=1/${step},scale=960:-2`;
}
