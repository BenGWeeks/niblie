import type { Device, Pet, Recording } from "./api";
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

export function dayActivity(
  data: Day,
  range: ActivityRange,
  zone: string,
  mode: LaneMode,
  filter: Filter,
  pet?: Pet,
  device?: Device,
) {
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
    filter === "all" ? clips : clips.filter((c) => eventKind(c) === filter),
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
  return { rows, view, stats, feeds };
}
