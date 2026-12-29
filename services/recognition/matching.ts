import { detailPositions } from "../../apps/web/src/lib/detail-positions";
import { isGoat } from "../../apps/web/src/lib/animal-species";

export type Detection = {
  clear?: boolean;
  species: string;
  box: number[];
  detectionScore: number;
  embedding: number[];
};
export type Preview = {
  frame: number;
  phase: "middle" | "start" | "detail";
  box: number[];
  detectionScore: number;
};
export type Reference = {
  id: string;
  petId: string;
  species: string;
  source: "gallery" | "confirmed-moment" | "confirmed-still";
  preview?: Preview;
  version: string;
  filename?: string;
  durationSeconds?: number;
};
export type Example = Reference & {
  embedding: number[];
  detectedSpecies: string;
  frameIndex?: number;
  box?: number[];
};
export type IdentityResult = {
  model: string;
  status: "matched" | "uncertain";
  matches: {
    petId: string;
    similarity: number;
    margin: number;
    support: number;
    frames: number;
    preview?: Preview;
  }[];
  referenceCount: number;
  maxVisibleAnimals: number;
  reason: string;
};
export const modelVersion = "rtdetr-v2-r18+pet-reid-small-v1";
export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || a.length !== 512) return -1;
  return a.reduce((sum, x, i) => sum + x * b[i], 0);
}
export const goatCheckVersion = "goat-crops-v2";

// The detector lacks a goat class. Its box can still locate a goat, but a
// coarse quadruped label is never sufficient to assign that species.
export function possibleGoat(label: string) {
  return ["goat", "sheep", "cow", "horse", "cat", "dog"].includes(
    label.toLowerCase(),
  );
}
export function compatible(a: string, b: string) {
  const norm = (x: string) =>
    ["cat", "dog"].includes(x.toLowerCase()) ? "small-pet" : x.toLowerCase();
  return norm(a) === norm(b);
}
type MatchOptions = {
  minimumSimilarity?: number;
  minimumMargin?: number;
  minimumSupport?: number;
  minimumFrames?: number;
};
type Support = {
  detectionScore: number;
  frameIndex: number;
  box: number[];
  similarity: number;
  margin: number;
  references: { example: Example; score: number }[];
};
// Votes arrive in descending similarity order. Keep one per frame, then
// maximize independent views before using total similarity to break ties.
function independentVotes(qualified: Support[], detailPass: boolean) {
  const seen = new Set<number>();
  const frames = qualified.filter(({ frameIndex }) => {
    if (seen.has(frameIndex)) return false;
    seen.add(frameIndex);
    return true;
  });
  if (!detailPass) return frames;

  // For each prefix of the twelve detail views, compare skipping the latest
  // vote with taking it alongside the best compatible earlier prefix.
  frames.sort((a, b) => a.frameIndex - b.frameIndex);
  const best: { votes: Support[]; score: number }[] = [{ votes: [], score: 0 }];
  for (const [i, vote] of frames.entries()) {
    let compatible = i;
    while (
      compatible > 0 &&
      detailPositions[vote.frameIndex] -
        detailPositions[frames[compatible - 1].frameIndex] <
        4
    )
      compatible--;
    const prior = best[compatible];
    const take = {
      votes: [...prior.votes, vote],
      score: prior.score + vote.similarity,
    };
    const skip = best[i];
    best.push(
      take.votes.length > skip.votes.length ||
        (take.votes.length === skip.votes.length && take.score > skip.score)
        ? take
        : skip,
    );
  }
  return best[frames.length].votes.sort((a, b) => b.similarity - a.similarity);
}

export type Evidence = {
  observations: Pick<Support, "frameIndex" | "box" | "detectionScore">[];
  references: Example[];
};

// Every vote covers at most one detection per animal per frame.
// A visitor can appear in different frames without changing peak occupancy.
export function coversDetections(
  frames: Detection[][],
  matches: IdentityResult["matches"],
) {
  const count = frames.reduce((total, frame) => total + frame.length, 0);
  return (
    count > 0 && count === matches.reduce((total, m) => total + m.frames, 0)
  );
}
export function matchFrames(
  frames: Detection[][],
  references: Example[],
  options?: MatchOptions,
) {
  return matchWithEvidence(frames, references, options).result;
}

// Keep the provenance of the winning detections separate from the public result.
// A weaker sighting elsewhere in the clip must neither add nor cancel a strong vote.
export function matchWithEvidence(
  frames: Detection[][],
  references: Example[],
  options: MatchOptions = {},
  detailPass = false,
) {
  const minimumSimilarity = options.minimumSimilarity ?? 0.5,
    minimumMargin = options.minimumMargin ?? 0.08,
    minimumSupport = options.minimumSupport ?? 2,
    minimumFrames = options.minimumFrames ?? 2;
  const candidates = new Map<string, Support[]>();
  frames.forEach((detections, frameIndex) => {
    for (const detection of detections) {
      const scored = references
        .filter((r) =>
          isGoat(r.species)
            ? r.detectedSpecies === "goat" && possibleGoat(detection.species)
            : compatible(r.detectedSpecies, detection.species),
        )
        .map((example) => ({
          example,
          score: cosine(detection.embedding, example.embedding),
        }))
        .sort((a, b) => b.score - a.score);
      const winner = scored[0];
      if (!winner || winner.score < minimumSimilarity) continue;
      const petId = winner.example.petId;
      const runner = scored.find((r) => r.example.petId !== petId);
      const margin = winner.score - (runner?.score ?? 0);
      if (margin < minimumMargin) continue;
      const seen = new Set<string>();
      const independent = scored.filter(({ example, score }) => {
        if (
          example.petId !== petId ||
          score < minimumSimilarity ||
          seen.has(example.id)
        )
          return false;
        seen.add(example.id);
        return true;
      });
      const votes = candidates.get(petId) ?? [];
      votes.push({
        frameIndex,
        box: detection.box,
        detectionScore: detection.detectionScore,
        similarity: winner.score,
        margin,
        references: independent,
      });
      candidates.set(petId, votes);
    }
  });
  const matches: IdentityResult["matches"] = [];
  const evidence = new Map<string, Evidence>();
  for (const [petId, votes] of candidates) {
    votes.sort((a, b) => b.similarity - a.similarity);
    let eligible = independentVotes(
      votes.filter((v) => v.references.length >= minimumSupport),
      detailPass,
    );
    if (eligible.length < minimumFrames) {
      eligible = independentVotes(
        votes.filter(
          (v) =>
            v.similarity >= Math.max(0.55, minimumSimilarity) &&
            v.margin >= Math.max(0.08, minimumMargin),
        ),
        detailPass,
      );
      if (eligible.length < Math.max(3, minimumFrames)) continue;
    }
    matches.push({
      petId,
      similarity: Number(
        Math.min(...eligible.map((v) => v.similarity)).toFixed(4),
      ),
      margin: Number(Math.min(...eligible.map((v) => v.margin)).toFixed(4)),
      support: Math.min(...eligible.map((v) => v.references.length)),
      frames: eligible.length,
    });
    const selected = eligible.slice(0, 3);
    const refs: Example[] = [];
    for (const { example } of selected
      .flatMap((v) => v.references)
      .sort((a, b) => b.score - a.score)) {
      if (!refs.some((e) => e.id === example.id)) refs.push(example);
      if (refs.length === 2) break;
    }
    evidence.set(petId, {
      observations: selected.map(({ frameIndex, box, detectionScore }) => ({
        detectionScore,
        frameIndex,
        box,
      })),
      references: refs,
    });
  }
  const result: IdentityResult = {
    model: modelVersion,
    status: matches.length ? "matched" : "uncertain",
    matches,
    referenceCount: references.length,
    maxVisibleAnimals: Math.max(0, ...frames.map((f) => f.length)),
    reason: !references.length
      ? "No usable approved references"
      : matches.length
        ? "Consistent visual match across sampled frames"
        : "Insufficient visual similarity, separation or repeated evidence",
  };
  return { result, evidence, candidates: new Set(candidates.keys()) };
}

// A brief view between sample points can contain the clearest markings.
// Never add up weak votes from successive passes or accept a new, unrelated
// name. The second set must qualify on its own under exactly the same rules.
export async function matchMoment(
  frames: Detection[][],
  references: Example[],
  between?: () => Promise<Detection[][]>,
  excludedPetIds: string[] = [],
  detail?: () => Promise<Detection[][]>,
  initialPhase: Preview["phase"] = "middle",
) {
  if (excludedPetIds.length)
    references = references.filter((r) => !excludedPetIds.includes(r.petId));
  const first = matchWithEvidence(
    frames,
    references,
    {},
    initialPhase === "detail",
  );
  // Each pass must qualify independently and corroborate a previous
  // candidate. Never use a third pass to overrule a conflicting match.
  if (between && !first.result.matches.length && first.candidates.size) {
    const candidates = new Set(first.candidates);
    for (const [index, sample] of [between, detail].entries()) {
      if (!sample) break;
      const next = matchWithEvidence(
        await sample(),
        references,
        {},
        index === 1,
      );
      first.result.maxVisibleAnimals = Math.max(
        first.result.maxVisibleAnimals,
        next.result.maxVisibleAnimals,
      );
      if (next.result.matches.length) {
        const consistent = next.result.matches.filter((m) =>
          candidates.has(m.petId),
        );
        if (!consistent.length) break;
        next.result.matches = consistent;
        next.result.maxVisibleAnimals = first.result.maxVisibleAnimals;
        return {
          result: next.result,
          evidence: next.evidence,
          alternate: true,
        };
      }
      if (next.candidates.size) {
        for (const id of candidates)
          if (!next.candidates.has(id)) candidates.delete(id);
        if (!candidates.size) break;
      }
    }
  }
  return { result: first.result, evidence: first.evidence, alternate: false };
}
// A different cat elsewhere in the clip cannot answer a rejected still.
export function supportsTarget(
  target: Preview,
  observation: Evidence["observations"][number],
) {
  if (observation.frameIndex !== target.frame) return false;
  const [x, y, r, b] = observation.box,
    [l, t, right, bottom] = target.box;
  const intersection =
    Math.max(0, Math.min(right, r) - Math.max(l, x)) *
    Math.max(0, Math.min(bottom, b) - Math.max(t, y));
  const union = (r - x) * (b - y) + (right - l) * (bottom - t) - intersection;
  return union > 0 && intersection / union >= 0.85;
}

/** A clip-level label must not label every passing animal frame automatically. */
export function coherentReferences(examples: Example[]): Example[] {
  const groups = new Map<string, Example[]>(),
    result = examples.filter(
      (e) => e.source === "gallery" || e.source === "confirmed-still",
    );
  for (const e of examples.filter((e) => e.source === "confirmed-moment")) {
    const key = e.id + ":" + e.petId;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  for (const group of groups.values()) {
    const remaining = new Set(group),
      clusters: Example[][] = [];
    while (remaining.size) {
      const seed = [...remaining][0],
        cluster = [...remaining].filter(
          (e) => e === seed || cosine(seed.embedding, e.embedding) >= 0.7,
        );
      for (const e of cluster) remaining.delete(e);
      clusters.push(cluster);
    }
    clusters.sort((a, b) => b.length - a.length);
    if (
      clusters[0]?.length >= 2 &&
      clusters[0].length > (clusters[1]?.length ?? 0)
    )
      result.push(...clusters[0]);
  }
  return result;
}
