import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, ne, or } from "drizzle-orm";
import { requireAdmin } from "./access";
import { db, saveOnContention } from "./db";
import { claimLifetime, receipt } from "./feed-history";
import { HttpError } from "./http-error";
import {
  connectedFeeder,
  feederBinding,
  feedLink,
  inspectBinding,
  readyFeeder,
  sendPortions,
} from "./local-feeder";
import {
  gramsPerPortion,
  supportsLocalFeeding,
  portionLabel,
  type FeedControls,
  type FeedReview,
} from "./manual-feed";
import {
  devices,
  deviceFoods,
  foodCalibrations,
  manualFeeds,
  homeAssistantConnections,
  session,
  user,
  member,
  portionCalibrations,
} from "./schema";

type Reader = Pick<typeof db, "select">;
type Feed = typeof manualFeeds.$inferSelect;
type Scope = { householdId: string; deviceId: string };
type Actor = Scope & { userId: string; sessionId: string };
type Confirmation = Pick<FeedReview, "id" | "portions" | "expires" | "proof">;
// A pending check always blocks, including after a server clock correction.
const pending = and(
  isNull(manualFeeds.checkedAt),
  ne(manualFeeds.status, "reported"),
)!;
const cooldown = 120000;

function scope({ householdId, deviceId }: Scope) {
  return and(
    eq(manualFeeds.householdId, householdId),
    eq(manualFeeds.deviceId, deviceId),
  );
}

async function feeder(reader: Reader, { householdId, deviceId }: Scope) {
  const [d] = await reader
    .select()
    .from(devices)
    .where(and(eq(devices.householdId, householdId), eq(devices.id, deviceId)));
  if (!d) throw new HttpError(404, "Device not found.");
  if (!supportsLocalFeeding(d))
    throw new HttpError(409, "This device does not support local dispensing.");
  return d;
}

async function sample(reader: Reader, { householdId, deviceId }: Scope) {
  const [row] = await reader
    .select({
      assignment: deviceFoods.id,
      portion: portionCalibrations,
      food: foodCalibrations,
    })
    .from(deviceFoods)
    .leftJoin(
      portionCalibrations,
      and(
        eq(portionCalibrations.id, deviceFoods.portionCalibrationId),
        eq(portionCalibrations.householdId, householdId),
        eq(portionCalibrations.deviceId, deviceId),
        eq(portionCalibrations.foodId, deviceFoods.foodId),
      ),
    )
    .leftJoin(
      foodCalibrations,
      and(
        eq(foodCalibrations.id, deviceFoods.calibrationId),
        eq(foodCalibrations.householdId, householdId),
        eq(foodCalibrations.foodId, deviceFoods.foodId),
      ),
    )
    .where(
      and(
        eq(deviceFoods.householdId, householdId),
        eq(deviceFoods.deviceId, deviceId),
        isNull(deviceFoods.endsAt),
      ),
    )
    .orderBy(desc(deviceFoods.startsAt))
    .limit(1);
  const perPiece = row?.food
    ? row.food.sampleMilligrams / 1000 / row.food.samplePieces
    : null;
  return {
    assignment: row?.assignment ?? null,
    grams: gramsPerPortion(row?.portion, perPiece),
  };
}

function hold(last?: Feed, trial?: { starts: number }) {
  if (!last) return "";
  const result = receipt(last);
  if (result.status === "sending")
    return "Waiting for the feeder. Do not send another portion.";
  if (result.needsCheck)
    return "Check the bowl, hopper and feeder before sending more food.";
  if (trial && last.requestedAt.getTime() >= trial.starts)
    return "The supervised portion has already been requested. Check the bowl and report.";
  if (Date.now() - (last.completedAt ?? last.requestedAt).getTime() < cooldown)
    return "Please wait two minutes between manual feeds.";
  return "";
}

async function deviceBinding(device: typeof devices.$inferSelect) {
  if (!device.enabled) throw new HttpError(409, "This feeder is disabled.");
  const binding = await feederBinding(device.householdId, device.id);
  if (!binding)
    throw new HttpError(
      409,
      "Local control isn’t connected. Pair this PLAF103 with Petlibro Local in Home Assistant and link it on the Niblie server.",
    );
  return binding;
}

async function paired(device: typeof devices.$inferSelect) {
  return connectedFeeder(await deviceBinding(device));
}

export async function feedControls(target: Scope): Promise<FeedControls> {
  const device = await feeder(db, target);
  const rows = await db
    .select()
    .from(manualFeeds)
    .where(scope(target))
    .orderBy(desc(pending), desc(manualFeeds.requestedAt))
    .limit(10);
  const status = {
    history: rows.map(receipt),
    gramsPerPortion: (await sample(db, target)).grams,
  };
  let reason = hold(rows[0]);
  let link: FeedControls["link"];
  try {
    const binding = await deviceBinding(device);
    link = { state: "unverified", checkedAt: null, lastOutput: null };
    const check = await inspectBinding(binding);
    link = feedLink(check.data, binding);
    // An output count is a device report, even for an empty hopper.
    // Use the recorded test label only on the very same observation.
    if (link.lastOutput) {
      const at = Date.parse(link.lastOutput.at);
      const test = status.history.find(
        (item) =>
          item.purpose !== "manual" &&
          item.reportedAt &&
          Date.parse(item.reportedAt) === at,
      );
      if (test) link.lastOutput.summary = test.summary;
    }
    reason = hold(rows[0], binding.trial);
    if (!reason) {
      readyFeeder(check);
      return {
        ...status,
        ...(binding.emptyHopper
          ? { gramsPerPortion: null, emptyHopper: true }
          : {}),
        link,
        maxPortions: binding.maxPortions,
        ...(binding.trial
          ? { supervisedUntil: new Date(binding.trial.expires).toISOString() }
          : {}),
        ready: true,
        reason: "",
      };
    }
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    reason ||= e.message;
  }
  return { ...status, link, maxPortions: 0, ready: false, reason };
}

type Ready = Awaited<ReturnType<typeof paired>>;

// The checks against Home Assistant may take seconds. Recheck the account and
// the saved connection inside the same write transaction as the reservation.
async function authorizeClaim(reader: Reader, target: Actor, ready: Ready) {
  const [current] = await reader
    .select({
      role: member.role,
      updatedAt: homeAssistantConnections.updatedAt,
    })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .innerJoin(
      member,
      and(
        eq(member.userId, user.id),
        eq(member.organizationId, target.householdId),
      ),
    )
    .leftJoin(
      homeAssistantConnections,
      eq(homeAssistantConnections.householdId, member.organizationId),
    )
    .where(
      and(
        eq(session.id, target.sessionId),
        eq(session.userId, target.userId),
        gt(session.expiresAt, new Date()),
        eq(user.twoFactorEnabled, true),
        or(
          isNull(session.activeOrganizationId),
          eq(session.activeOrganizationId, target.householdId),
        ),
      ),
    );
  if (!current)
    throw new HttpError(403, "Your household access changed. Sign in again.");
  requireAdmin(current.role);
  if (current.updatedAt?.getTime() !== ready.connection.updatedAt.getTime())
    throw new HttpError(
      409,
      "The Home Assistant connection changed. Review the feed again.",
    );
}
async function reviewState(
  reader: Reader,
  target: Actor,
  ready: Ready,
  portions: number,
) {
  if (
    portions < 1 ||
    !Number.isInteger(portions) ||
    portions > ready.binding.maxPortions
  )
    throw new HttpError(400, "Choose a valid portion count.");
  const device = await feeder(reader, target);
  if (!device.enabled) throw new HttpError(409, "This feeder is disabled.");
  const [last] = await reader
    .select()
    .from(manualFeeds)
    .where(scope(target))
    .orderBy(desc(pending), desc(manualFeeds.requestedAt))
    .limit(1);
  const reason = hold(last, ready.binding.trial);
  if (reason) throw new HttpError(409, reason);
  const { assignment, grams } = await sample(reader, target);
  return {
    deviceName: device.name,
    assignment,
    estimatedMilligrams:
      ready.binding.emptyHopper || grams === null
        ? null
        : Math.round(grams * 1000 * portions),
    previous: last?.id ?? null,
  };
}

// Sign the operator binding, previous dispense and food assignment as well as
// the account, session and amount. A stale review cannot move to another feeder.
function signature(
  target: Actor,
  ready: Ready,
  state: Awaited<ReturnType<typeof reviewState>>,
  { id, portions, expires }: Omit<Confirmation, "proof">,
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new HttpError(
      503,
      "Local dispensing needs a persistent server secret.",
    );
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "niblie/manual-feed/v1",
        target,
        ready.binding,
        ready.connection.updatedAt,
        ready.before.state,
        ready.before.message,
        state,
        id,
        portions,
        expires,
      ]),
    )
    .digest("hex");
}

export async function reviewFeed(
  target: Actor,
  portions: number,
): Promise<FeedReview> {
  const ready = await paired(await feeder(db, target));
  const state = await reviewState(db, target, ready, portions);
  const review = {
    id: randomUUID(),
    portions,
    expires: Math.min(
      Date.now() + claimLifetime,
      ready.binding.trial?.expires ?? Infinity,
    ),
  };
  const weight =
    state.estimatedMilligrams === null
      ? "weight unknown"
      : "about " + Number((state.estimatedMilligrams / 1000).toFixed(2)) + " g";
  return {
    ...review,
    ...(ready.binding.emptyHopper ? { emptyHopper: true } : {}),
    proof: signature(target, ready, state, review),
    deviceName: state.deviceName,
    description: ready.binding.emptyHopper
      ? "Empty hopper test · runs the motor once"
      : (ready.binding.trial ? "Supervised test · " : "") +
        portionLabel(portions) +
        " · " +
        weight,
  };
}

async function previous(reader: Reader, target: Actor, id: string) {
  const [row] = await reader
    .select()
    .from(manualFeeds)
    .where(
      and(
        scope(target),
        eq(manualFeeds.id, id),
        eq(manualFeeds.requestedBy, target.userId),
      ),
    );
  return row;
}

export async function confirmFeed(target: Actor, confirmation: Confirmation) {
  const { id, portions, expires, proof } = confirmation;
  const existing = await previous(db, target, id);
  if (existing) return receipt(existing);
  const stale = new HttpError(
    409,
    "The review expired or the feeder changed. Review it again.",
  );
  if (expires <= Date.now()) throw stale;
  const ready = await paired(await feeder(db, target));
  // Fail closed if the operator disabled or changed the binding during preflight.
  const current = await feederBinding(target.householdId, target.deviceId);
  if (JSON.stringify(current) !== JSON.stringify(ready.binding)) throw stale;
  // Serialise across users and app instances. No network operation occurs
  // inside the write transaction. The winner commits before any motor command.
  const duplicate = await saveOnContention((writer) =>
    writer.transaction(async (tx) => {
      const prior = await previous(tx, target, id);
      if (prior) return prior;
      await authorizeClaim(tx, target, ready);
      const state = await reviewState(tx, target, ready, portions);
      const expected = signature(target, ready, state, confirmation);
      if (
        expires <= Date.now() ||
        proof.length !== expected.length ||
        !timingSafeEqual(Buffer.from(proof), Buffer.from(expected))
      )
        throw stale;
      await tx.insert(manualFeeds).values({
        id,
        deviceId: target.deviceId,
        householdId: target.householdId,
        requestedBy: target.userId,
        requestedAt: new Date(),
        requestedPortions: portions,
        purpose: ready.binding.emptyHopper
          ? "empty-test"
          : ready.binding.trial
            ? "supervised"
            : "manual",
        estimatedMilligrams: state.estimatedMilligrams,
        status: "sending",
      });
      return null;
    }),
  );
  if (duplicate) return receipt(duplicate);
  const result = await sendPortions(ready, portions, id);
  // The claim and the single physical command stay outside the retry. Only
  // the guarded write of the same receipt can wait for a database lock.
  const completedAt = new Date();
  const [row] = await saveOnContention((writer) =>
    writer
      .update(manualFeeds)
      .set({ ...result, completedAt })
      .where(
        and(
          scope(target),
          eq(manualFeeds.id, id),
          eq(manualFeeds.status, "sending"),
        ),
      )
      .returning(),
  );
  if (!row)
    throw new HttpError(409, "Check the feeder before sending more food.");
  return receipt(row);
}

export async function markChecked(target: Actor, id: string) {
  const [row] = await db
    .select()
    .from(manualFeeds)
    .where(and(scope(target), eq(manualFeeds.id, id)));
  if (!row || !receipt(row).needsCheck)
    throw new HttpError(409, "No outstanding check for that request.");
  const [updated] = await saveOnContention((writer) =>
    writer
      .update(manualFeeds)
      .set({
        status: receipt(row).status,
        checkedAt: new Date(),
        checkedBy: target.userId,
      })
      .where(
        and(
          scope(target),
          eq(manualFeeds.id, id),
          eq(manualFeeds.status, row.status),
          isNull(manualFeeds.checkedAt),
        ),
      )
      .returning(),
  );
  if (!updated)
    throw new HttpError(409, "This report has changed. Refresh the feeder.");
  return receipt(updated);
}
