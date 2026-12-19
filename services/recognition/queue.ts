import { createHash } from "node:crypto";
import { modelVersion, type Reference } from "./matching";
export type Animal = { id: string; species: string; breed: string | null };
export type Clip = {
  id: string;
  filename: string;
  durationSeconds: number;
  source: string;
  recognition: {
    referenceVersion?: string;
    pipelineVersion?: string;
    status?: string;
    reason?: string;
    maxVisibleAnimals?: number;
    presenceVerified?: boolean;
  } | null;
};
export type Manifest = {
  animals: Animal[];
  references: Reference[];
  pending: Clip[];
};

// Keep the evidence hash byte-for-byte compatible with existing decisions.
// Upgrading verification must not resurrect a dismissed suggestion.
export function versions(
  references: Reference[],
  animals: Animal[],
  appearanceModel: string,
) {
  const referenceVersion = createHash("sha256")
    .update("appearance-v5-full-presence")
    .update(JSON.stringify(references))
    .digest("hex");
  const ids = new Set(references.map((r) => r.petId));
  const descriptions = animals
    .filter((a) => ids.has(a.id))
    .map(({ id, breed, species }) => ({ id, breed, species }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const pipelineVersion = createHash("sha256")
    .update(
      JSON.stringify([
        "supporting-crops-v2-offset",
        modelVersion,
        appearanceModel,
        descriptions,
      ]),
    )
    .digest("hex");
  return { referenceVersion, pipelineVersion };
}

export function diagnosticId(id: string) {
  return createHash("sha256").update(id).digest("hex").slice(0, 12);
}

export class RetryQueue {
  private failures = new Map<string, { count: number; retryAt: number }>();
  defer(id: string, now = Date.now()) {
    const count = (this.failures.get(id)?.count ?? 0) + 1;
    const seconds = Math.min(600, 30 * 2 ** (count - 1));
    this.failures.set(id, { count, retryAt: now + 1000 * seconds });
    return seconds;
  }
  done(id: string) {
    this.failures.delete(id);
  }
  batch(
    pending: Clip[],
    referenceVersion: string,
    pipelineVersion: string,
    onlyRecording?: string,
    now = Date.now(),
  ) {
    for (const [id, { retryAt }] of this.failures)
      if (now > retryAt + 3600000) this.failures.delete(id);
    const eligible = pending.filter((clip) => {
      if ((this.failures.get(clip.id)?.retryAt ?? 0) > now) return false;
      if (onlyRecording && onlyRecording !== clip.id) return false;
      const previous = clip.recognition;
      if (previous?.referenceVersion !== referenceVersion) return true;
      if (
        previous.reason === "Guess dismissed by a reviewer." ||
        previous.reason === "Remaining guesses await review."
      )
        return false;
      return (
        !!onlyRecording ||
        (previous.status === "uncertain" &&
          previous.pipelineVersion !== pipelineVersion &&
          (previous.maxVisibleAnimals ?? 0) > 0 &&
          previous.presenceVerified !== false)
      );
    });
    // Keep fresh clips ahead of old work even during a pipeline upgrade.
    const priority = (clip: Clip) =>
      (clip.recognition ? 2 : 0) + (clip.source === "animal-camera" ? 0 : 1);
    return eligible.sort((a, b) => priority(a) - priority(b)).slice(0, 10);
  }
}
