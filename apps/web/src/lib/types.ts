export type IdentityRecognition = {
  model: string;
  referenceVersion?: string;
  pipelineVersion?: string;
  excludedPetIds?: string[];
  retryRequested?: boolean;
  trainingState?: "confident" | "deferred";
  skippedPreviews?: ReviewPreview[];
  recoveryId?: string;
  /** A rejected identity can be reconsidered only at this exact location. */
  retryPreview?: ReviewPreview;
  /** Human labels are tied to one detection, never all frames of the clip. */
  stillLabels?: { petId: string; preview: ReviewPreview }[];
  status: "matched" | "uncertain";
  matches: {
    petId: string;
    similarity: number;
    margin: number;
    support: number;
    frames: number;
    preview?: ReviewPreview;
  }[];
  referenceCount: number;
  maxVisibleAnimals: number;
  appearanceChecked?: boolean;
  allDetectionsMatched?: boolean;
  presenceVerified?: boolean;
  appearanceModel?: string;
  reason: string;
};
export type ReviewPreview = {
  frame: number;
  phase: "middle" | "start" | "detail";
  box: number[];
  detectionScore: number;
};
export type Pet = {
  id: string;
  name: string;
  species: string;
  sex?: "unknown" | "male" | "female";
  breed?: string | null;
  identifyingFeatures?: string | null;
  color: string;
  weightKg?: number | null;
  targetWeightGrams?: number | null;
  notes?: string | null;
  photoFilename?: string | null;
  dateOfBirth?: string | null;
  stats?: {
    galleryCount: number;
    taggedMomentCount: number;
    latestWeightGrams: number | null;
  };
};
export type Device = {
  id: string;
  name: string;
  kind: string;
  model?: string | null;
  location?: string | null;
  streamKey?: string | null;
  routineRule?: import("./routine-moments").RoutineRule | null;
  recordSightings?: boolean;
  recordMotion?: boolean;
  recordedPreview?: boolean;
  lastDetectionCheck?: string | null;
  homeAssistantEntityId?: string | null;
  enabled: boolean;
};
export type Recording = {
  groupedForTraining?: boolean;
  identifyAnimal?: boolean;
  id: string;
  deviceId: string;
  petId?: string | null;
  petIds?: string[];
  animalReview?: "unidentified" | "animals" | "none";
  startedAt: string;
  durationSeconds: number;
  source: string;
  routineRule?: import("./routine-moments").RoutineRule | null;
  routineMatch?: boolean;
  protectedActivity?: boolean;
  cameraEvents?: import("./camera-events").CameraKind[];
  recognition?: IdentityRecognition | null;
  frameLabels?: {
    index: number;
    seconds: number;
    label: string;
    source: "ai" | "human";
  }[];
  estimatedGrams?: number | null;
  confidence?: number | null;
  reviewed: boolean;
  identityReviewedAt?: string | null;
};
export type Household = {
  id: string;
  name: string;
  role: string;
  // Older servers and the offline demo do not report a build.
  serverVersion?: string;
  requireTwoFactor?: boolean;
};

export function confirmedAnimalIds(
  recording: Pick<Recording, "petIds" | "petId">,
): string[] {
  return recording.petIds?.length
    ? recording.petIds
    : recording.petId
      ? [recording.petId]
      : [];
}

/** Human review always takes precedence over machine suggestions. */
export function momentAnimalIds(recording: Recording): string[] {
  const confirmed = confirmedAnimalIds(recording);
  if (
    recording.identityReviewedAt ||
    confirmed.length ||
    recording.animalReview === "none"
  )
    return confirmed;
  return recording.recognition?.matches.map((m) => m.petId) ?? [];
}
