type Candidate = {
  id: string;
  deviceId: string;
  startedAt: Date;
  petIds: string[];
  petId: string | null;
  recognition: { stillLabels?: { petId: string; preview?: unknown }[] } | null;
};

const budget = 60;
const fullClipBudget = 12;
const separation = 10 * 60_000;

// The caller supplies this household's human-confirmed animal recordings.
// UTC bands approximate changes in lighting without requiring camera location.
export function reviewedReferences<T extends Candidate>(
  clips: readonly T[],
  petId: string,
): T[] {
  const cameras = new Map<string, Map<number, T[]>>();
  const selected: T[] = [];
  let fullClips = 0;
  for (const clip of clips) {
    const ids = clip.petIds.length ? clip.petIds : [clip.petId];
    const labels = clip.recognition?.stillLabels;
    if (
      !ids.includes(petId) ||
      (labels
        ? !labels.find((l) => l.petId === petId)?.preview
        : ids.length !== 1)
    )
      continue;
    const bands = cameras.get(clip.deviceId) ?? new Map<number, T[]>();
    cameras.set(clip.deviceId, bands);
    const band = Math.floor(clip.startedAt.getUTCHours() / 4);
    const bucket = bands.get(band) ?? [];
    bucket.push(clip);
    bands.set(band, bucket);
  }
  // Draw one clip per camera each round. Prefer labelled crops within
  // each time band. Use a fixed order so polling never reshuffles the index.
  const queues = [...cameras.keys()].sort().map((camera) => {
    const bands = cameras.get(camera)!;
    const times: number[] = [];
    const buckets = [...bands.keys()]
      .sort()
      .map((key) =>
        bands
          .get(key)!
          .sort(
            (a, b) =>
              Number(!!a.recognition?.stillLabels) -
                Number(!!b.recognition?.stillLabels) ||
              a.startedAt.getTime() - b.startedAt.getTime() ||
              a.id.localeCompare(b.id),
          ),
      );
    return { times, buckets };
  });
  while (selected.length < budget) {
    const start = selected.length;
    for (const { times, buckets } of queues) {
      let found = false;
      while (buckets.length && !found) {
        const bucket = buckets.shift()!;
        while (bucket.length) {
          const clip = bucket.pop()!;
          const time = clip.startedAt.getTime();
          if (times.some((t) => Math.abs(t - time) < separation)) continue;
          if (!clip.recognition?.stillLabels) {
            if (fullClips >= fullClipBudget) continue;
            fullClips++;
          }
          times.push(time);
          selected.push(clip);
          found = true;
          break;
        }
        if (bucket.length) buckets.push(bucket);
      }
      if (selected.length === budget) break;
    }
    if (selected.length === start) break;
  }
  return selected;
}
