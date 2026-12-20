import type { NotificationPreferences } from "../../web/src/lib/notification-preferences";

import {
  sameKinds,
  type ActivityChoices,
} from "../../web/src/lib/camera-events";
export type Following = ActivityChoices;
export function follow(
  selection: Following,
  field: "petIds" | "deviceIds",
  id: string,
  on: boolean,
): Following {
  const ids = new Set(selection[field]);
  if (on) ids.add(id);
  else ids.delete(id);
  return {
    petIds: selection.petIds,
    deviceIds: selection.deviceIds,
    [field]: Array.from(ids),
    ...(selection.cameraTypes
      ? {
          cameraTypes: Object.fromEntries(
            Object.entries(selection.cameraTypes).filter(
              ([key]) => field !== "deviceIds" || ids.has(key),
            ),
          ),
        }
      : {}),
  };
}

export function sameFollows(a: Following, b: Following) {
  return (
    sameKinds(a, b) &&
    (["petIds", "deviceIds"] as const).every((field) => {
      const selected = new Set(a[field]);
      return (
        selected.size === b[field].length &&
        b[field].every((id) => selected.has(id))
      );
    })
  );
}

export function clockInput(text: string) {
  const digits = text.replace(/\D/g, "").slice(0, 4);
  return digits.length <= 2
    ? digits
    : digits.slice(0, 2) + ":" + digits.slice(2);
}

export function preferenceBody(
  saved: NotificationPreferences,
  draft: NotificationPreferences,
) {
  // Only change preferences offered here. Partial time inputs must never prevent
  // someone disabling quiet hours or overwrite a previously saved schedule.
  const next = {
    ...saved,
    feedingProblem: draft.feedingProblem,
    quietHours: draft.quietHours,
  };
  if (!draft.quietHours) return next;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!time.test(draft.quietStart) || !time.test(draft.quietEnd))
    throw Error("Enter both times in 24-hour format, for example 22:30.");
  if (draft.quietStart === draft.quietEnd)
    throw Error(
      "Choose different start and end times, or turn off quiet hours.",
    );
  const timeZone = draft.timeZone.trim();
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    throw Error("Enter a valid time zone, for example Europe/London.");
  }
  return {
    ...next,
    quietStart: draft.quietStart,
    quietEnd: draft.quietEnd,
    timeZone,
  };
}
