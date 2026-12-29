import { groupedActivity } from "./routine-moments";
import { and, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { db, saveOnContention } from "./db";
import { HttpError } from "./http-error";
import { hasSuggestedIdentity, needsIdentityReview } from "./moment-activity";
import { activityFollows, devices, pets, recordings } from "./schema";
import { momentAnimalIds, type Recording } from "./types";

type Member = { memberId: string; householdId: string };
import {
  cameraKinds,
  cameraKindsFor,
  type CameraTimes,
  type ActivityChoices,
} from "./camera-events";
type Selection = ActivityChoices;
type Times = Record<string, number>;
type Follows = Pick<typeof activityFollows.$inferSelect, "pets" | "devices"> & {
  cameraTypes?: CameraTimes;
};

export function cameraFollowTimes(
  devices: Times,
  previous: CameraTimes,
  input: Selection["cameraTypes"],
  now: number,
): CameraTimes {
  if (Object.keys(input ?? {}).some((id) => !Object.hasOwn(devices, id)))
    throw new HttpError(400, "Select this camera before choosing alert types.");
  return Object.fromEntries(
    Object.entries(devices).map(([id, started]) => {
      // Older clients send only the master switch. Preserve the user's filters.
      const prior = previous[id];
      const types =
        input?.[id] ??
        (prior
          ? cameraKinds.filter((kind) => Object.hasOwn(prior, kind))
          : cameraKinds);
      if (!types.length)
        throw new HttpError(400, "Select at least one activity type.");
      return [
        id,
        Object.fromEntries(
          types.map((kind) => [kind, prior ? (prior[kind] ?? now) : started]),
        ),
      ];
    }),
  );
}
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
  const subscriptions = {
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
  const follows = {
    ...subscriptions,
    cameraTypes: cameraFollowTimes(
      subscriptions.devices,
      saved?.cameraTypes ?? {},
      input?.cameraTypes,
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
      cameraTypes: Object.fromEntries(
        Object.entries(follows.cameraTypes).map(([id, saved]) => [
          id,
          cameraKinds.filter((kind) => Object.hasOwn(saved, kind)),
        ]),
      ),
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
  if (groupedActivity(clip)) return;
  const after = (times: Times, id: string) =>
    Object.hasOwn(times, id) && Date.parse(clip.startedAt) > times[id];
  const suggested = needsIdentityReview(clip);
  const ids =
    clip.animalReview === "none" || (hasSuggestedIdentity(clip) && !suggested)
      ? []
      : Array.from(new Set(momentAnimalIds(clip))).filter((id) =>
          allowed.has(id),
        );
  const types = follows.cameraTypes?.[clip.deviceId];
  const cameraMatch =
    after(follows.devices, clip.deviceId) &&
    (!types ||
      cameraKindsFor(clip).some(
        (kind) =>
          types[kind] !== undefined &&
          Date.parse(clip.startedAt) > types[kind]!,
      ));
  if (!cameraMatch && !ids.some((id) => after(follows.pets, id))) return;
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
      routineRule: recordings.routineRule,
      routineMatch: recordings.routineMatch,
      estimatedGrams: recordings.estimatedGrams,
      frameLabels: recordings.frameLabels,
      cameraEvents: recordings.cameraEvents,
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
            ...(row.cameraEvents?.length
              ? { cameraEvents: row.cameraEvents }
              : {}),
            durationSeconds: row.durationSeconds,
            ...match,
          },
        ]
      : [];
  });
}
