import type { Recording } from "./types";
export const cameraKinds = ["animal", "person", "vehicle", "motion"] as const;
export type CameraKind = (typeof cameraKinds)[number];
export const cameraLabels: Record<CameraKind, string> = {
  animal: "Animals",
  person: "People",
  vehicle: "Vehicles",
  motion: "Other motion",
};
export type CameraChoices = Partial<Record<string, CameraKind[]>>;
export type CameraTimes = Record<string, Partial<Record<CameraKind, number>>>;
export type ActivityChoices = {
  petIds: string[];
  deviceIds: string[];
  cameraTypes?: CameraChoices;
};
export function selectedKinds(choices: ActivityChoices, id: string) {
  if (!choices.deviceIds.includes(id)) return [];
  return choices.cameraTypes?.[id] ?? [...cameraKinds];
}
export function sameKinds(a: ActivityChoices, b: ActivityChoices) {
  return a.deviceIds.every((id) => {
    const left = selectedKinds(a, id),
      right = selectedKinds(b, id);
    return left.length === right.length && left.every((k) => right.includes(k));
  });
}
export function setKind(
  choices: ActivityChoices,
  id: string,
  kind: CameraKind,
  active: boolean,
): ActivityChoices {
  const next = new Set(selectedKinds(choices, id));
  if (active) next.add(kind);
  else next.delete(kind);
  const cameraTypes = { ...choices.cameraTypes };
  const devices = new Set(choices.deviceIds);
  if (next.size) {
    cameraTypes[id] = cameraKinds.filter((k) => next.has(k));
    devices.add(id);
  } else {
    delete cameraTypes[id];
    devices.delete(id);
  }
  return { cameraTypes, petIds: choices.petIds, deviceIds: [...devices] };
}
export function cameraKindsFor(clip: Recording): CameraKind[] {
  const kinds = new Set(clip.cameraEvents ?? []);
  if (clip.animalReview === "none") kinds.delete("animal");
  else if (
    clip.petId ||
    clip.petIds?.length ||
    clip.source === "animal-camera" ||
    (!clip.identityReviewedAt && clip.recognition?.matches.length)
  )
    kinds.add("animal");
  if (kinds.size > 1) kinds.delete("motion");
  return kinds.size ? cameraKinds.filter((k) => kinds.has(k)) : ["motion"];
}
export function cameraSubjects(
  clip: Recording,
  translate: (label: string) => string = (label) => label,
) {
  return cameraKindsFor(clip)
    .filter((k) => k === "person" || k === "vehicle")
    .map((k) => translate(k === "person" ? "Person" : "Vehicle"))
    .join(" · ");
}
