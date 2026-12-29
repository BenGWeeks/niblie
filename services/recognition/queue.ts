import { createHash } from "node:crypto";
import {
  modelVersion,
  goatCheckVersion,
  type Reference,
  type Preview,
} from "./matching";
import { isGoat, goatIds } from "../../apps/web/src/lib/animal-species";
export type Animal = {
  id: string;
  species: string;
  breed: string | null;
  identifyingFeatures?: string | null;
};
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
    excludedPetIds?: string[];
    retryRequested?: boolean;
    recoveryId?: string;
    skippedPreviews?: Preview[];
    retryPreview?: Preview;
    matches?: { petId: string; preview?: Preview }[];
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
    .map(({ id, breed, species, identifyingFeatures }) => ({
      id,
      breed,
      species,
      identifyingFeatures: identifyingFeatures || undefined,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const pipelineVersion = createHash("sha256")
    .update(
      JSON.stringify([
        "supporting-crops-v4-progressive",
        ...(references.some((r) => isGoat(r.species))
          ? [goatCheckVersion]
          : []),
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
    {
      onlyRecording,
      now = Date.now(),
      animals = [],
    }: { onlyRecording?: string; now?: number; animals?: Animal[] } = {},
  ) {
    const goats = new Set(goatIds(animals));
    for (const [id, { retryAt }] of this.failures)
      if (now > retryAt + 3600000) this.failures.delete(id);
    const eligible = pending.filter((clip) => {
      if ((this.failures.get(clip.id)?.retryAt ?? 0) > now) return false;
      if (onlyRecording && onlyRecording !== clip.id) return false;
      const previous = clip.recognition;
      if (previous?.retryRequested) return true;
      if (previous?.referenceVersion !== referenceVersion) return true;
      if (
        previous.reason === "Guess dismissed by a reviewer." ||
        previous.reason === "Remaining guesses await review."
      )
        return false;
      return (
        !!onlyRecording ||
        (previous.status === "matched" &&
          previous.pipelineVersion !== pipelineVersion &&
          !!previous.matches?.some((m) => !m.preview || goats.has(m.petId))) ||
        (previous.status === "uncertain" &&
          previous.pipelineVersion !== pipelineVersion &&
          (previous.maxVisibleAnimals ?? 0) > 0 &&
          previous.presenceVerified !== false)
      );
    });
    // Keep fresh clips ahead of old work even during a pipeline upgrade.
    const priority = (clip: Clip) =>
      clip.recognition?.retryRequested
        ? -1
        : (clip.recognition ? 2 : 0) +
          (clip.source === "animal-camera" ? 0 : 1);
    return eligible.sort((a, b) => priority(a) - priority(b)).slice(0, 10);
  }
}
