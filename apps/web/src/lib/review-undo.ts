import { recordings } from "./schema";
import { reviewFields, unchangedLabels } from "./training-review";
import { db } from "./db";

type Clip = Parameters<typeof unchangedLabels>[0];
function values(row: Clip) {
  const {
    petId,
    petIds,
    recognition,
    animalReview,
    identityReviewedAt,
    identityReviewedBy,
  } = row;
  return {
    petId,
    petIds,
    recognition,
    animalReview,
    identityReviewedAt,
    identityReviewedBy,
  };
}

// Only keep the last answer per reviewer in this gateway process. A restart,
// another answer, or a new recognition result invalidates Undo.
const recent = new Map<
  string,
  {
    token: string;
    before: ReturnType<typeof values>;
    after: Clip;
    expires: number;
  }
>();
export function rememberReview(user: string, before: Clip, after: Clip) {
  const token = crypto.randomUUID();
  const expires = Date.now() + 15000;
  recent.set(user, { token, before: values(before), after, expires });
  setTimeout(() => {
    if (recent.get(user)?.token === token) recent.delete(user);
  }, 15000).unref();
  return token;
}
export async function undoReview(user: string, current: Clip, token: string) {
  const saved = recent.get(user);
  if (
    !saved ||
    saved.token !== token ||
    Date.now() >= saved.expires ||
    saved.after.householdId !== current.householdId ||
    saved.after.id !== current.id ||
    saved.after.identityReviewedBy !== current.identityReviewedBy
  )
    return false;
  recent.delete(user);
  const rows = await db
    .update(recordings)
    .set(saved.before)
    .where(unchangedLabels(saved.after))
    .returning({ id: reviewFields.id });
  return rows.length === 1;
}
