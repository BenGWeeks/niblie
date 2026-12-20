export type PhoneSnapshot = {
  scope: string;
  quiet: boolean;
  enabled: boolean;
  now: number;
  events: { id: string; at: number; kind: "feeding" | "activity" }[];
};

// Only opaque server identifiers are retained alongside the opt-in time.
// No alert text, names, household IDs, tokens or cookies are copied.
export type PhoneRegistration = {
  server: string;
  scope: string;
  after: number;
  seen: string[];
};
const limit = 24;
function opaque(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{32}$/i.test(value);
}
function time(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

export function parseRegistration(
  raw: string | null,
): PhoneRegistration | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (
      typeof value?.server !== "string" ||
      !value.server ||
      !opaque(value.scope) ||
      !time(value.after) ||
      !Array.isArray(value.seen) ||
      value.seen.length > limit ||
      !value.seen.every(opaque)
    )
      return null;
    return {
      server: value.server,
      scope: value.scope,
      after: value.after,
      seen: value.seen,
    };
  } catch {
    return null;
  }
}

export function checkSnapshot(data: PhoneSnapshot) {
  if (
    !opaque(data.scope) ||
    typeof data.enabled !== "boolean" ||
    typeof data.quiet !== "boolean" ||
    !time(data.now) ||
    !Array.isArray(data.events) ||
    data.events.length > limit ||
    !data.events.every(
      (e) =>
        e &&
        opaque(e.id) &&
        time(e.at) &&
        (e.kind === "activity" || e.kind === "feeding"),
    )
  )
    throw Error("Invalid notification response.");
  return data;
}

export function startPhone(
  server: string,
  snapshot: PhoneSnapshot,
): PhoneRegistration {
  checkSnapshot(snapshot);
  return {
    server,
    scope: snapshot.scope,
    after: snapshot.now,
    seen: snapshot.events.map((event) => event.id),
  };
}

export function nextPhone(
  saved: PhoneRegistration,
  server: string,
  snapshot: PhoneSnapshot,
) {
  checkSnapshot(snapshot);
  if (
    !server ||
    saved.server !== server ||
    saved.scope !== snapshot.scope ||
    !snapshot.enabled
  )
    return null;
  // Clips can be matched several minutes after capture. Keep the original
  // opt-in time except while quiet; use stable IDs instead of poll time.
  const after = snapshot.quiet
    ? Math.max(saved.after, snapshot.now)
    : saved.after;
  const notify =
    !snapshot.quiet &&
    snapshot.events.some(
      (event) => event.at > after && !saved.seen.includes(event.id),
    );
  const seen = Array.from(
    new Set([...snapshot.events.map((e) => e.id), ...saved.seen]),
  ).slice(0, limit);
  return { notify, registration: { server, scope: saved.scope, after, seen } };
}
