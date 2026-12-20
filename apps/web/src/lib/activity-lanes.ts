import {
  confirmedAnimalIds,
  momentAnimalIds,
  type Device,
  type Pet,
  type Recording,
} from "./types";

export const ranges = [1440, 360, 60, 15] as const;
export const fullDay = { start: 0, zoom: 0 };
export type ActivityRange = typeof fullDay;
export type LaneMode = "pets" | "cameras";
export type TimedMoment = { clip: Recording; minute: number };
export type ActivityView = ActivityRange & {
  moments: TimedMoment[];
  rollingFrom?: number;
};

// A centred zoom may start between regular boundaries. Stop at the edge
// before stepping to a neighbouring day so no view straddles two dates.
export function panWindow(
  { start, zoom }: ActivityRange,
  direction: number,
): ActivityRange {
  const span = ranges[zoom];
  if (direction < 0)
    return { start: start === 0 ? -span : Math.max(0, start - span), zoom };
  return {
    start: start + span === 1440 ? 1440 : Math.min(1440 - span, start + span),
    zoom,
  };
}

export function zoomAround(zoom: number, minute: number): ActivityRange {
  const span = ranges[zoom];
  const step = [1440, 60, 15, 5][zoom];
  const start = Math.round((minute - span / 2) / step) * step;
  return { zoom, start: Math.max(0, Math.min(1440 - span, start)) };
}

// The day API has already filtered by local calendar date. Position by wall
// time, but keep playback in real chronological order across clock changes.
export function activityMinute(timeZone: string) {
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  return (at: number) => {
    const [h, m, s] = clock.format(at).split(":").map(Number);
    return h * 60 + m + s / 60;
  };
}

export function activityView(
  clips: Recording[],
  range: ActivityRange,
  timeZone: string,
  rollingFrom?: number,
): ActivityView {
  const minuteOfDay = activityMinute(timeZone);
  const { start, zoom } = range;
  const end = start + ranges[zoom];
  const moments: TimedMoment[] = [];
  for (const clip of clips) {
    const at = Date.parse(clip.startedAt);
    if (!Number.isFinite(at)) continue;
    let minute;
    if (rollingFrom === undefined) {
      minute = minuteOfDay(at);
      if (minute < start || minute >= end) continue;
    } else {
      minute = (at - rollingFrom) / 60000;
      if (minute <= start || minute > end) continue;
    }
    moments.push({ clip, minute });
  }
  moments.sort(
    (a, b) => Date.parse(a.clip.startedAt) - Date.parse(b.clip.startedAt),
  );
  return { ...range, rollingFrom, moments };
}

export type ActivityLane = {
  id: string;
  name: string;
  pet?: Pet;
  moments: TimedMoment[];
};

/** Only pet rows distinguish confirmed sightings from pending identities.
 * The recording itself remains a single moment on the device row. */
export function laneCounts(row: ActivityLane) {
  const total = row.moments.length;
  if (!row.pet) return { count: total, suggestions: 0 };
  const count = row.moments.filter(({ clip }) =>
    confirmedAnimalIds(clip).includes(row.id),
  ).length;
  return { count, suggestions: total - count };
}

export function activityLanes(
  mode: LaneMode,
  moments: TimedMoment[],
  pets: Pet[],
  devices: Device[],
  subject?: Pet,
): ActivityLane[] {
  const rows = new Map<string, ActivityLane>();
  if (mode === "cameras") {
    for (const device of devices) {
      if (!subject && device.enabled && device.kind.includes("camera")) {
        rows.set(device.id, { id: device.id, name: device.name, moments: [] });
      }
    }
    for (const moment of moments) {
      const id = moment.clip.deviceId;
      if (!rows.has(id)) {
        // A past recording still belongs to its camera if it is now offline.
        const device = devices.find((d) => d.id === id);
        rows.set(id, {
          id,
          name: device?.name ?? "Previous device",
          moments: [],
        });
      }
      rows.get(id)!.moments.push(moment);
    }
  } else {
    for (const pet of subject ? [subject] : pets) {
      rows.set(pet.id, { id: pet.id, name: pet.name, pet, moments: [] });
    }
    const other: ActivityLane = {
      id: "other",
      name: "Other moments",
      moments: [],
    };
    for (const moment of moments) {
      let assigned = false;
      for (const id of new Set(momentAnimalIds(moment.clip))) {
        const row = rows.get(id);
        if (row) {
          row.moments.push(moment);
          assigned = true;
        }
      }
      if (!assigned) other.moments.push(moment);
    }
    if (other.moments.length) rows.set(other.id, other);
  }
  return [...rows.values()];
}

// Keep the clicked badge's membership stable as the selected clip moves the
// playhead and the timeline repacks. Read current clip data in playback order.
export type ActivityGroup = { laneId: string; clipIds: ReadonlySet<string> };

export function groupMoments(
  rows: ActivityLane[],
  group: ActivityGroup | null,
  selectedId: string | undefined,
) {
  if (!group || !selectedId) return null;
  const row = rows.find((lane) => lane.id === group.laneId);
  if (!row) return null;
  const moments = row.moments.filter(({ clip }) => group.clipIds.has(clip.id));
  if (moments.length < 2 || !moments.some(({ clip }) => clip.id === selectedId))
    return null;
  return { name: row.name, moments };
}

export type ActivityMarker = {
  moment: TimedMoment;
  clips: Recording[];
  x: number;
  space: number;
  selected: boolean;
};

// Pack only neighbouring clips that would collide at the available width.
// An active clip always pins its group to its exact position on every lane.
export function laneMarkers(
  moments: TimedMoment[],
  { start, zoom }: ActivityRange,
  activeId: string,
  width: number,
  compact: boolean,
): ActivityMarker[] {
  const gap = compact ? 30 : 48;
  const markers: ActivityMarker[] = [];
  for (const moment of [...moments].sort((a, b) => a.minute - b.minute)) {
    const x = ((moment.minute - start) * width) / ranges[zoom];
    const selected = moment.clip.id === activeId;
    const previous = markers.at(-1);
    if (previous && x - previous.x < gap) {
      previous.clips.push(moment.clip);
      if (selected) {
        previous.moment = moment;
        previous.x = x;
        previous.selected = true;
      }
    } else {
      markers.push({ moment, clips: [moment.clip], x, selected, space: 0 });
    }
  }
  const edge = compact ? 12 : 24;
  for (const [i, marker] of markers.entries()) {
    const { x } = marker;
    marker.space =
      Math.floor(
        Math.min(
          2 * (x + edge),
          2 * (width - x + edge),
          i ? x - markers[i - 1].x : Infinity,
          markers[i + 1] ? markers[i + 1].x - x : Infinity,
        ),
      ) - (compact ? 4 : 10);
  }
  return markers;
}

export function minuteLabel(
  minute: number,
  twelveHour: boolean,
  short = false,
) {
  const h = Math.floor(minute / 60);
  const m = Math.floor(minute % 60);
  const minutes = short && !m ? "" : ":" + String(m).padStart(2, "0");
  if (twelveHour)
    return (h % 12 || 12) + minutes + (h % 24 < 12 ? " am" : " pm");
  return String(h).padStart(2, "0") + minutes;
}
