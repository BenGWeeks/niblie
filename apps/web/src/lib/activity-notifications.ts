import { and, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { db, saveOnContention } from "./db";
import { HttpError } from "./http-error";
import { hasSuggestedIdentity, needsIdentityReview } from "./moment-activity";
import { activityFollows, devices, pets, recordings } from "./schema";
import { momentAnimalIds, type Recording } from "./types";

type Member = { memberId: string; householdId: string };
type Selection = { petIds: string[]; deviceIds: string[] };
type Times = Record<string, number>;
type Follows = Pick<typeof activityFollows.$inferSelect, "pets" | "devices">;
export const privateResponse = {
  headers: { "Cache-Control": "private, no-store" },
};

function followTimes(
  ids: string[],
  allowed: { id: string }[],
  previous: Times,
  now: number,
) {
  const valid = new Set(allowed.map((item) => item.id));
  return Object.fromEntries(
    ids.map((id) => {
      if (!valid.has(id))
        throw new HttpError(
          400,
          "Choose a pet or camera available in this household.",
        );
      return [id, Object.hasOwn(previous, id) ? previous[id] : now];
    }),
  );
}

export async function activitySettings(
  { memberId, householdId }: Member,
  input?: Selection,
) {
  const [animals, cameras, [saved]] = await Promise.all([
    db
      .select({
        id: pets.id,
        name: pets.name,
        photoFilename: pets.photoFilename,
        species: pets.species,
        color: pets.color,
      })
      .from(pets)
      .where(eq(pets.householdId, householdId))
      .orderBy(pets.name, pets.id),
    db
      .select({ id: devices.id, name: devices.name, kind: devices.kind })
      .from(devices)
      .where(
        and(
          eq(devices.householdId, householdId),
          eq(devices.enabled, true),
          inArray(devices.kind, ["camera", "camera-feeder"]),
        ),
      )
      .orderBy(devices.name, devices.id),
    db
      .select()
      .from(activityFollows)
      .where(eq(activityFollows.memberId, memberId)),
  ]);
  const previous = saved ?? { pets: {}, devices: {} };
  const selected = (allowed: { id: string }[], times: Times) =>
    allowed.map((item) => item.id).filter((id) => Object.hasOwn(times, id));
  const now = Date.now();
  const follows = {
    pets: followTimes(
      input?.petIds ?? selected(animals, previous.pets),
      animals,
      previous.pets,
      now,
    ),
    devices: followTimes(
      input?.deviceIds ?? selected(cameras, previous.devices),
      cameras,
      previous.devices,
      now,
    ),
  };
  if (input) {
    await saveOnContention((writer) =>
      writer
        .insert(activityFollows)
        .values({ memberId, ...follows })
        .onConflictDoUpdate({ target: activityFollows.memberId, set: follows }),
    );
  }
  return {
    householdId,
    follows,
    choices: {
      pets: animals,
      devices: cameras,
      petIds: Object.keys(follows.pets),
      deviceIds: Object.keys(follows.devices),
    },
  };
}

// A human decision supersedes all guesses. Uncertain candidates never cause
// a pet alert. A camera follow can still report the recording as activity.
export function activityMatch(
  clip: Recording,
  follows: Follows,
  allowed: Map<string, string>,
) {
  const after = (times: Times, id: string) =>
    Object.hasOwn(times, id) && Date.parse(clip.startedAt) > times[id];
  const suggested = needsIdentityReview(clip);
  const ids =
    clip.animalReview === "none" || (hasSuggestedIdentity(clip) && !suggested)
      ? []
      : Array.from(new Set(momentAnimalIds(clip))).filter((id) =>
          allowed.has(id),
        );
  if (
    !after(follows.devices, clip.deviceId) &&
    !ids.some((id) => after(follows.pets, id))
  )
    return;
  return {
    petNames: ids.map((id) => allowed.get(id)!),
    suggested: suggested && ids.length > 0,
  };
}

export function following({
  choices,
}: Awaited<ReturnType<typeof activitySettings>>) {
  return !!(choices.petIds.length || choices.deviceIds.length);
}

export async function matchedActivity(
  settings: Awaited<ReturnType<typeof activitySettings>>,
  now: Date,
  windowMs = 86_400_000,
) {
  if (!following(settings)) return [];
  const { householdId, choices, follows } = settings;
  const animals = new Map(choices.pets.map((p) => [p.id, p.name]));
  const cameras = new Map(choices.devices.map((d) => [d.id, d.name]));
  const clips = await db
    .select({
      id: recordings.id,
      deviceId: recordings.deviceId,
      petId: recordings.petId,
      petIds: recordings.petIds,
      animalReview: recordings.animalReview,
      identityReviewedAt: recordings.identityReviewedAt,
      recognition: recordings.recognition,
      startedAt: recordings.startedAt,
      source: recordings.source,
      durationSeconds: recordings.durationSeconds,
      reviewed: recordings.reviewed,
    })
    .from(recordings)
    .where(
      and(
        eq(recordings.householdId, householdId),
        gt(recordings.startedAt, new Date(now.getTime() - windowMs)),
        lte(recordings.startedAt, now),
      ),
    )
    .orderBy(desc(recordings.startedAt), desc(recordings.id));
  return clips.flatMap((row) => {
    const deviceName = cameras.get(row.deviceId);
    if (!deviceName) return [];
    const startedAt = row.startedAt.toISOString();
    const match = activityMatch(
      {
        ...row,
        startedAt,
        identityReviewedAt: row.identityReviewedAt?.toISOString(),
      },
      follows,
      animals,
    );
    return match
      ? [
          {
            id: row.id,
            deviceId: row.deviceId,
            deviceName,
            startedAt,
            ...match,
          },
        ]
      : [];
  });
}
