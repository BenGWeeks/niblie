import type { Device, Pet, Recording } from "./api";
import { validDay } from "./calendar";
import type { FeedReceipt } from "../../web/src/lib/manual-feed";
import {
  activityLanes,
  activityMinute,
  activityView,
  ranges,
  type ActivityRange,
  type LaneMode,
} from "../../web/src/lib/activity-lanes";
import {
  eventKind,
  matchesEvent,
  needsIdentityReview,
} from "../../web/src/lib/moment-activity";
import { confirmedAnimalIds, momentAnimalIds } from "../../web/src/lib/types";

export type Day = {
  recordings: Recording[];
  pets: Pet[];
  devices: Device[];
  feeds?: FeedReceipt[];
  canEdit: boolean;
};
export type Filter = "all" | ReturnType<typeof eventKind>;

export function dayPath(day: string, zone: string) {
  return "/api/v1/day?date=" + day + "&timeZone=" + encodeURIComponent(zone);
}

export function initialActivityDay(today: string, day?: string) {
  // Keep the live view for today. Never request a future or malformed date.
  return day && validDay(day) && day < today ? day : null;
}

export function notificationClip(
  clips: Recording[],
  deviceId?: string,
  momentId?: string,
) {
  if (!deviceId || !momentId) return undefined;
  // Resolve only inside the authenticated day response, including older
  // moments beyond the first page of thumbnails.
  return clips.find(
    (clip) => clip.id === momentId && clip.deviceId === deviceId,
  );
}

export function dayActivity(
  data: Day,
  range: ActivityRange,
  zone: string,
  homeMode: LaneMode,
  eventFilter: Filter,
  pet?: Pet,
  device?: Device,
) {
  const mode: LaneMode = pet ? "cameras" : device ? "pets" : homeMode;
  const filter = pet ? "all" : eventFilter;
  const clips = data.recordings.filter(
    (clip) =>
      (!pet || momentAnimalIds(clip).includes(pet.id)) &&
      (!device || device.id === clip.deviceId),
  );
  const confirmed = new Set(clips.flatMap(confirmedAnimalIds));
  const stats = {
    moments: clips.length,
    cameras: new Set(clips.map((c) => c.deviceId)).size,
    seen: data.pets.filter((p) => confirmed.has(p.id)).length,
    review: clips.filter(needsIdentityReview).length,
  };
  const view = activityView(
    filter === "all" ? clips : clips.filter((c) => matchesEvent(c, filter)),
    range,
    zone,
  );
  const rows = activityLanes(
    mode,
    view.moments,
    data.pets,
    device ? [device] : data.devices,
    pet,
  );
  const minuteOfDay = activityMinute(zone);
  const feeds =
    pet || (filter !== "all" && filter !== "feed")
      ? []
      : (data.feeds ?? []).filter((feed) => {
          if (device && device.id !== feed.deviceId) return false;
          const minute = minuteOfDay(Date.parse(feed.requestedAt));
          return (
            minute >= range.start && minute < range.start + ranges[range.zoom]
          );
        });
  return { rows, view, stats, feeds, mode };
}
