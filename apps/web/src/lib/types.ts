export type Pet = {
  id: string;
  name: string;
  species: string;
  sex?: "unknown" | "male" | "female";
  breed?: string | null;
  color: string;
  weightKg?: number | null;
  targetWeightGrams?: number | null;
  notes?: string | null;
  photoFilename?: string | null;
  dateOfBirth?: string | null;
};
export type Device = {
  id: string;
  name: string;
  kind: string;
  model?: string | null;
  location?: string | null;
  streamKey?: string | null;
  enabled: boolean;
};
export type Recording = {
  id: string;
  deviceId: string;
  petId?: string | null;
  petIds?: string[];
  animalReview?: "unidentified" | "animals" | "none";
  startedAt: string;
  durationSeconds: number;
  source: string;
  estimatedGrams?: number | null;
  confidence?: number | null;
  reviewed: boolean;
  identityReviewedAt?: string | null;
};
export type Household = { id: string; name: string; role: string };
