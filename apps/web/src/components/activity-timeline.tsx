"use client";
import type { Translate } from "@/lib/language";
import { useTranslate } from "@/components/language";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Activity,
  Car,
  UserRound,
  ArrowLeft,
  Droplets,
  Wifi,
  Armchair,
  Camera,
  CircleCheck,
  Clock3,
  DoorOpen,
  Film,
  PawPrint,
  Play,
  Sparkles,
  Sprout,
  Utensils,
  Wheat,
} from "lucide-react";
import {
  activityLanes,
  laneCounts,
  laneMarkers,
  groupMoments,
  type ActivityGroup,
  minuteLabel,
  panWindow,
  ranges,
  zoomAround,
  type ActivityMarker,
  type ActivityRange,
  type ActivityView,
  type LaneMode,
} from "@/lib/activity-lanes";
import { cameraSubjects } from "@/lib/camera-events";
import { eventKind, hasSuggestedIdentity } from "@/lib/moment-activity";
import {
  momentAnimalIds,
  type Device,
  type Pet,
  type Recording,
} from "@/lib/types";
import { useDates } from "./date-preferences";
import { MomentDialog } from "./moment-animals";
import { TimelineControls } from "./timeline-controls";
import type { ScheduledFeed } from "@/lib/activity-schedule";
import type { FeedReceipt } from "@/lib/manual-feed";
import { FeedHistory } from "./manual-feed";
import { Button } from "./ui/button";
import s from "./activity-timeline.module.css";

type Props = {
  view: ActivityView;
  mode: LaneMode;
  onMode?: (mode: LaneMode) => void;
  activeLane?: string;
  onLane?: (id?: string) => void;
  onRange: (next: ActivityRange) => void;
  devices: Device[];
  pets: Pet[];
  subject?: Pet;
  schedule?: ScheduledFeed[];
  feeds?: FeedReceipt[];
  allowNextDay?: boolean;
  editable: boolean;
  onSaved: () => Promise<unknown>;
  demo?: boolean;
};

function cameraIcon(device?: Device) {
  if (device?.kind === "fountain") return Droplets;
  const text = device?.location || device?.name || "";
  if (/\b(barn|stable)\b/i.test(text)) return Wheat;
  if (/\b(garden|yard|outdoor|patio)\b/i.test(text)) return Sprout;
  if (/\b(lounge|living room|sitting room)\b/i.test(text)) return Armchair;
  if (/\b(door|porch|entry)\b/i.test(text)) return DoorOpen;
  if (/\bkitchen\b/i.test(text) || device?.kind.includes("feeder"))
    return Utensils;
  return device && !device.kind.includes("camera") ? Wifi : Camera;
}

function Portraits({ animals, demo }: { animals: Pet[]; demo: boolean }) {
  return (
    <span className={s.portraits} aria-hidden="true">
      {animals
        .slice(0, 2)
        .map((p) =>
          p.photoFilename && !demo ? (
            <Image
              key={p.id}
              src={`/api/v1/pets/${p.id}/photo`}
              alt=""
              width={44}
              height={44}
              unoptimized
            />
          ) : (
            <span key={p.id}>{p.name.slice(0, 1)}</span>
          ),
        )}
    </span>
  );
}

function Thumbnail({
  clip,
  demo,
  eager = false,
}: {
  clip: Recording;
  demo: boolean;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className={s.thumbnail}>
      {demo || failed === clip.id ? (
        <Film size={21} aria-hidden />
      ) : (
        <Image
          src={`/api/v1/recordings/${clip.id}/thumbnail`}
          alt=""
          width={240}
          height={135}
          unoptimized
          loading={eager ? "eager" : "lazy"}
          onError={() => setFailed(clip.id)}
        />
      )}
    </span>
  );
}

function momentTitle(clip: Recording, count: number, tr: Translate) {
  if (eventKind(clip) === "feed") return tr("Scheduled feed window");
  if (count > 1) return tr("Spotted together");
  if (count) return tr("Pet sighting");
  const detected = cameraSubjects(clip, tr);
  if (detected)
    return eventKind(clip) === "animal"
      ? tr("Animal ·") + " " + detected
      : detected;
  if (clip.animalReview === "none") return tr("No animals");
  return eventKind(clip) === "animal"
    ? tr("Unidentified animal")
    : tr("Movement");
}

const tones = [s.blue, s.green, s.purple, s.amber];

function cameraSources(devices: Device[], ids: Set<string>) {
  const cameras = devices.filter(
    (d) => (d.enabled && d.kind.includes("camera")) || ids.has(d.id),
  );
  const labels = cameras.map(
    (d) =>
      d.location?.trim() ||
      d.name.replace(/(?:\s+(?:camera|feeder))+$/i, "").trim() ||
      d.name,
  );
  return new Map(
    cameras.map((device, i) => {
      const label =
        labels.indexOf(labels[i]) === labels.lastIndexOf(labels[i])
          ? labels[i]
          : device.name;
      return [
        device.id,
        {
          name: device.name,
          label,
          Icon: cameraIcon(device),
          tone: tones[i % tones.length],
        },
      ];
    }),
  );
}

const previousCamera = {
  name: "Previous device",
  label: "Device",
  Icon: Wifi,
  tone: s.neutral,
};

const events = {
  mixed: { Icon: Film, label: "Mixed" },
  animal: { Icon: PawPrint, label: "Animal" },
  feed: { Icon: Clock3, label: "Feed window" },
  person: { Icon: UserRound, label: "Person" },
  vehicle: { Icon: Car, label: "Vehicle" },
  motion: { Icon: Activity, label: "Motion" },
};

function LaneMarker({
  marker,
  mode,
  other,
  compact,
  viewPhoto,
  source,
  animals,
  demo,
  onChoose,
}: {
  marker: ActivityMarker;
  mode: LaneMode;
  other: boolean;
  compact: boolean;
  viewPhoto: boolean;
  source: typeof previousCamera;
  animals: Pet[];
  demo: boolean;
  onChoose: () => void;
}) {
  const tr = useTranslate();

  const { time } = useDates();
  const { moment, clips, selected, x, space } = marker;
  const { clip } = moment;
  const count = clips.length;
  const mixed = clips.some((r) => r.deviceId !== clip.deviceId);
  const { Icon, tone, label, name } =
    mixed && !selected
      ? {
          ...previousCamera,
          name: tr("Multiple devices"),
          label: tr("Devices"),
        }
      : source;
  const ai = clips.some(hasSuggestedIdentity);
  const kind = eventKind(clip);
  const mixedEvents = !selected && clips.some((r) => eventKind(r) !== kind);
  const { Icon: EventIcon, label: eventName } =
    events[mixedEvents ? "mixed" : kind];
  const event = tr(eventName);
  const inCamera = mode === "cameras";
  const names = animals.map((p) => p.name).join(" & ");
  const cameraCaption =
    animals.length > 1 && count > 1 && !selected
      ? tr("{0} pets", animals.length)
      : names || event;
  const caption = inCamera ? cameraCaption : other ? event : label;
  // Leave room for a complete short label beside the icon or portraits.
  const iconWidth =
    inCamera && animals.length ? (animals.length > 1 ? 38 : 23) : 15;
  const chipWidth = 26 + iconWidth + Math.min(caption.length * 7.5, 82);
  const photo = viewPhoto && !compact && space >= Math.max(132, chipWidth + 59);
  const tiny = compact || space < chipWidth;
  const stamp = time(clip.startedAt);
  const hint = [
    stamp,
    name,
    names || momentTitle(clip, 0, tr),
    ai ? tr("Includes an AI suggestion") : null,
    count > 1 ? tr("{0} grouped moments", count) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      data-timeline-marker={clip.id}
      className={`${s.marker} ${tone}`}
      data-size={tiny ? "dot" : photo ? "photo" : "chip"}
      data-ai={ai}
      aria-pressed={selected}
      aria-label={hint}
      title={hint}
      style={{
        left: x + "px",
        maxWidth: Math.max(20, Math.min(photo ? 204 : 160, space)) + "px",
      }}
      onClick={onChoose}
    >
      {photo && <Thumbnail clip={clip} demo={demo} />}
      {inCamera && animals.length ? (
        <Portraits animals={animals} demo={demo} />
      ) : inCamera || other ? (
        <EventIcon size={15} />
      ) : (
        <Icon size={15} />
      )}
      {!tiny && (
        <span className={s.caption}>
          <span>{caption}</span>
          {photo && <time>{stamp}</time>}
        </span>
      )}
      {count > 1 && <b className={s.count}>{count}</b>}
      {ai && (
        <span className={s.spark}>
          <Sparkles size={12} />
        </span>
      )}
    </button>
  );
}

function MomentPreview({
  selected,
  camera,
  animals,
  demo,
  onPlay,
}: {
  selected: Recording;
  camera: string;
  animals: Pet[];
  demo: boolean;
  onPlay: () => void;
}) {
  const tr = useTranslate();

  const { time, date } = useDates();
  return (
    <div className={s.detail}>
      <button
        type="button"
        className={s.play}
        disabled={demo}
        onClick={onPlay}
        aria-label={tr(
          "Play moment at {0} on {1}",
          time(selected.startedAt),
          date(selected.startedAt),
        )}
      >
        <Thumbnail clip={selected} demo={demo} eager />
        {!demo && (
          <span>
            <Play size={15} fill="currentColor" />
          </span>
        )}
      </button>
      <div className={s.description} aria-live="polite" aria-atomic="true">
        <div className={s.when}>
          <Clock3 size={14} />
          <time dateTime={selected.startedAt}>{time(selected.startedAt)}</time>
          <Camera size={15} />
          <span title={camera}>{camera}</span>
          <small>{selected.durationSeconds}s</small>
        </div>
        <h3>{momentTitle(selected, animals.length, tr)}</h3>
        <div className={s.faces}>
          {animals.length > 0 && (
            <>
              <Portraits animals={animals} demo={demo} />
              <span>{animals.map((p) => p.name).join(" & ")}</span>
            </>
          )}
          {hasSuggestedIdentity(selected) ? (
            <span className={s.ai}>
              <Sparkles size={14} />
              {tr("AI suggestion")}
            </span>
          ) : animals.length > 0 ? (
            <span className={s.confirmed}>
              <CircleCheck size={14} />
              {tr("Confirmed")}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ActivityTimeline({
  view,
  mode,
  onMode,
  onLane,
  activeLane,
  onRange,
  devices,
  pets,
  subject,
  schedule = [],
  feeds = [],
  allowNextDay = false,
  editable,
  onSaved,
  demo = false,
}: Props) {
  const tr = useTranslate();

  const { start, zoom, moments, rollingFrom } = view;
  const rolling = rollingFrom !== undefined;
  const { time, preferences } = useDates();
  const [selectedId, setSelectedId] = useState<string>();
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const [open, setOpen] = useState<Recording | null>(null);
  const panel = useRef<HTMLElement>(null);
  const focusMarker = useRef(false);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, []);

  function focusSelectedMarker() {
    const marker = '[data-timeline-marker][aria-pressed="true"]';
    const target =
      panel.current?.querySelector<HTMLButtonElement>(
        `[data-group-lane] ${marker}`,
      ) ?? panel.current?.querySelector<HTMLButtonElement>(marker);
    target?.focus();
  }
  // Regrouping may replace the focused button. Keep keyboard focus on
  // the selected recording so that Enter always activates the previewed clip.
  useEffect(() => {
    if (focusMarker.current) {
      focusSelectedMarker();
      focusMarker.current = false;
    }
  }, [selectedId]);

  const compact = width < 560;
  const rail = compact
    ? Math.min(118, Math.max(88, Math.floor(width * 0.32)))
    : width < 850
      ? 145
      : 178;
  const edge = compact ? 12 : 24;
  const track = Math.max(1, width - rail - edge * 2);
  const span = ranges[zoom];
  const end = start + span;
  const twelve = preferences.clock === "12";
  const tick = (m: number, short = false) =>
    rolling
      ? time(new Date(rollingFrom + m * 60000))
      : minuteLabel(m, twelve, short);
  const range =
    tick(start) + "–" + (rolling && end === 1440 ? tr("Now") : tick(end));
  const active =
    moments.find((m) => m.clip.id === selectedId) ??
    moments.findLast((m) => momentAnimalIds(m.clip).length > 0) ??
    moments.at(-1);

  const selected = active?.clip;
  const activeX = active ? ((active.minute - start) * track) / span : 0;
  const labelHalf = twelve ? (compact ? 28 : 39) : compact ? 20 : 28;
  const labelX = Math.max(
    labelHalf - edge,
    Math.min(track + edge - labelHalf, activeX),
  );
  const steps = compact
    ? track < (twelve ? 200 : 160)
      ? 2
      : zoom === 0 && !rolling
        ? 4
        : 3
    : zoom === 3
      ? 5
      : zoom === 0 && width >= 850
        ? 8
        : 6;
  const byId = new Map(pets.map((p) => [p.id, p]));
  function animalsIn(clips: Recording[]) {
    return [...new Set(clips.flatMap(momentAnimalIds))]
      .map((id) => byId.get(id))
      .filter((p): p is Pet => !!p);
  }
  const currentCameras = new Set(moments.map((m) => m.clip.deviceId));
  const sources = cameraSources(devices, currentCameras);
  const cameraFor = (clip: Recording) =>
    sources.get(clip.deviceId) ?? {
      ...previousCamera,
      name: tr(previousCamera.name),
      label: tr(previousCamera.label),
    };
  const animals = selected ? animalsIn([selected]) : [];
  const rows = activityLanes(mode, moments, pets, devices, subject).map(
    (row) => ({
      ...row,
      name: mode === "pets" && !row.pet ? tr("Other moments") : row.name,
      markers: laneMarkers(
        row.moments,
        view,
        selected?.id ?? "",
        track,
        compact,
      ),
    }),
  );
  const grouped = rows.some((row) =>
    row.markers.some((m) => m.clips.length > 1),
  );
  const scoped = groupMoments(rows, group, selectedId);
  const sequence = scoped?.moments ?? moments;
  const groupClock =
    scoped &&
    new Intl.DateTimeFormat(
      preferences.dateFormat === "us" ? "en-US" : "en-GB",
      {
        timeZone: preferences.timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: twelve,
      },
    );
  const suggested = moments.some((m) => hasSuggestedIdentity(m.clip));
  function changeZoom(level: number) {
    setGroup(null);
    const pivot = active?.minute ?? start + span / 2;
    const range = zoomAround(level, pivot);
    // Rolling windows include the right boundary. A clip at the start
    // belongs to the preceding window.
    if (rolling && pivot === range.start && range.start > 0)
      range.start = Math.max(0, range.start - ranges[level]);
    onRange(range);
    setSelectedId(selected?.id);
  }
  function choose(marker: ActivityMarker, laneId: string) {
    if (activeLane) onLane?.();
    const { clip } = marker.moment;
    if (scoped && marker.selected && group?.laneId === laneId && !demo) {
      setOpen(clip);
      return;
    }
    if (marker.clips.length > 1) {
      setGroup({
        laneId,
        clipIds: new Set(marker.clips.map((item) => item.id)),
      });
      setSelectedId(clip.id);
      return;
    }
    setGroup(null);
    if (clip.id !== selected?.id) setSelectedId(clip.id);
    else if (!demo) setOpen(clip);
  }
  function showAll() {
    setGroup(null);
    focusSelectedMarker();
  }
  const labels = [...sources]
    .filter(([id]) => currentCameras.has(id))
    .map(([, source]) => source);
  const showKey =
    mode === "pets" &&
    (compact ||
      rows.some((row) => row.pet && row.markers.some((m) => m.space < 100)));
  return (
    <section
      className={`profile-panel ${rolling ? "device-activity" : "day-timeline"} ${s.timeline}`}
      ref={panel}
      aria-label={tr("Activity timeline")}
      style={{ "--rail": rail + "px", "--edge": edge + "px" } as CSSProperties}
      onKeyDown={(event) => {
        if (open) return;
        if (event.key === "Escape" && scoped) {
          event.preventDefault();
          showAll();
          return;
        }
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const from =
          event.target instanceof HTMLButtonElement &&
          event.target.dataset.timelineMarker;
        if (!from) return;
        event.preventDefault();
        const inGroup =
          scoped &&
          event.target instanceof HTMLElement &&
          event.target.closest("[data-group-lane]") &&
          from === selectedId;
        const laneSequence = inGroup ? sequence : moments;
        const fromIndex = laneSequence.findIndex((m) => m.clip.id === from);
        const next =
          laneSequence[fromIndex + (event.key === "ArrowRight" ? 1 : -1)]?.clip;
        if (!next) return;
        if (!inGroup) setGroup(null);
        if (next.id === selected?.id) {
          focusSelectedMarker();
        } else {
          focusMarker.current = true;
          setSelectedId(next.id);
        }
      }}
    >
      <TimelineControls
        mode={mode}
        onMode={
          onMode &&
          ((next) => {
            setSelectedId(selected?.id);
            setGroup(null);
            onMode(next);
          })
        }
        zoom={zoom}
        range={range}
        timeZone={preferences.timeZone}
        onZoom={changeZoom}
        onPan={(direction) => {
          setGroup(null);
          onRange(panWindow(view, direction));
        }}
        earlier={!rolling || start > 0}
        later={allowNextDay || end < 1440}
        rolling={rolling}
        suggested={suggested}
        grouped={grouped}
      />
      {schedule.length > 0 && (
        <p className={s.scheduleKey}>
          <strong>{tr("Scheduled feeds")}</strong>{" "}
          {schedule
            .map(({ minute, weekday }) => `${weekday} ${tick(minute)}`)
            .join(" · ")}
          {tr(". Delivery unverified.")}
        </p>
      )}
      {!selected && !schedule.length ? (
        <div className={s.empty}>
          <Clock3 size={24} />
          <span>
            {subject
              ? tr("No sightings of {0} in this period.", subject.name)
              : tr("No saved moments in this period.")}
          </span>
          {zoom > 0 && (
            <button type="button" onClick={() => changeZoom(0)}>
              {tr("Show")} {rolling ? tr("24 hours") : tr("full day")}
            </button>
          )}
        </div>
      ) : (
        <>
          {showKey && (
            <div className={s.rooms}>
              {labels.map(({ tone, Icon, label }, i) => (
                <span key={i} className={tone}>
                  <Icon size={13} />
                  {label}
                </span>
              ))}
            </div>
          )}
          <div
            className={s.board}
            data-mode={mode}
            style={{ visibility: width ? "visible" : "hidden" }}
          >
            <div className={s.axis} aria-hidden="true">
              {Array.from({ length: steps + 1 }, (_, i) => {
                const x = (i * track) / steps;
                const wantShort = compact && zoom === 0 && !rolling;
                const hidden =
                  !!selected &&
                  Math.abs(x - labelX) <
                    labelHalf +
                      (wantShort ? (twelve ? 16 : 10) : twelve ? 30 : 20);
                const label =
                  rolling && end === 1440 && i === steps
                    ? tr("Now")
                    : tick(start + (i * span) / steps, wantShort);
                return (
                  <span
                    key={i}
                    className={s.tick}
                    style={{ left: (100 * i) / steps + "%" }}
                  >
                    {!hidden && <span>{label}</span>}
                  </span>
                );
              })}
              {schedule.map(({ minute }) => (
                <span
                  key={minute}
                  data-scheduled-feed=""
                  className={s.scheduleLine}
                  style={{ left: ((minute - start) * 100) / span + "%" }}
                />
              ))}
              {selected && (
                <>
                  <div
                    className={s.playhead}
                    style={{ left: activeX + "px" }}
                  />
                  <div className={s.now} style={{ left: labelX + "px" }}>
                    {time(selected.startedAt)}
                  </div>
                </>
              )}
            </div>
            {!selected ? (
              <div className={s.lane}>
                <div className={s.name}>
                  <strong>{tr("Schedule")}</strong>
                </div>
                <div className={s.track} />
              </div>
            ) : (
              rows.map((row) => {
                const source = sources.get(row.id);
                const RowIcon =
                  mode === "cameras" ? (source?.Icon ?? Camera) : Activity;
                const { count, suggestions } = laneCounts(row);
                const countLabel = row.pet
                  ? "{0} confirmed"
                  : count === 1
                    ? "{0} moment"
                    : "{0} moments";
                const active = activeLane === row.id;
                const label = (
                  <>
                    {row.pet ? (
                      <Portraits animals={[row.pet]} demo={demo} />
                    ) : (
                      <span
                        className={`${s.camera} ${source?.tone ?? s.neutral}`}
                      >
                        <RowIcon size={20} />
                      </span>
                    )}
                    <span className={s.laneCaption}>
                      <strong>
                        {compact && source ? source.label : row.name}
                      </strong>
                      <small>{tr(countLabel, count)}</small>
                      {suggestions > 0 && (
                        <small className={s.suggestions}>
                          {suggestions} {tr("AI")}
                        </small>
                      )}
                    </span>
                  </>
                );
                return (
                  <div
                    className={s.lane}
                    key={row.id}
                    role="group"
                    aria-label={row.name}
                    data-group-lane={
                      scoped && group?.laneId === row.id ? "" : undefined
                    }
                  >
                    {onLane && row.moments.length ? (
                      <button
                        type="button"
                        title={row.name}
                        className={s.name}
                        aria-pressed={active}
                        aria-label={[
                          row.name,
                          tr(
                            row.pet
                              ? count === 1
                                ? "{0} confirmed sighting"
                                : "{0} confirmed sightings"
                              : countLabel,
                            count,
                          ),
                          suggestions
                            ? tr(
                                suggestions === 1
                                  ? "{0} AI suggestion"
                                  : "{0} AI suggestions",
                                suggestions,
                              )
                            : null,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        onClick={() => {
                          setGroup(null);
                          onLane(active ? undefined : row.id);
                        }}
                      >
                        {label}
                      </button>
                    ) : (
                      <div className={s.name} title={row.name}>
                        {label}
                      </div>
                    )}
                    <div className={s.track}>
                      {row.markers.map((marker) => (
                        <LaneMarker
                          key={marker.clips[0].id}
                          marker={marker}
                          mode={mode}
                          compact={compact}
                          viewPhoto={zoom > 0}
                          other={mode === "pets" && !row.pet}
                          source={cameraFor(marker.moment.clip)}
                          animals={
                            marker.selected ? animals : animalsIn(marker.clips)
                          }
                          demo={demo}
                          onChoose={() => choose(marker, row.id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {!selected ? (
            <p className={s.note}>{tr("No saved moments in this period.")}</p>
          ) : scoped && groupClock ? (
            <div
              className={s.groupPreview}
              role="group"
              aria-label={tr("Grouped moments for {0}", scoped.name)}
            >
              <div className={s.groupHeader}>
                <h3>
                  {scoped.name} · {sequence.length} {tr("moments")}
                </h3>
                <Button variant="outline" onClick={showAll}>
                  <ArrowLeft size={16} /> {tr("All moments")}
                </Button>
              </div>
              <div className={s.groupClips}>
                {sequence.map(({ clip }, position) => {
                  const camera = cameraFor(clip).name;
                  const names = animalsIn([clip]).map((p) => p.name);
                  const identity =
                    names.join(" & ") || momentTitle(clip, 0, tr);
                  const ai = hasSuggestedIdentity(clip);
                  const stamp = groupClock.format(new Date(clip.startedAt));
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      aria-current={
                        clip.id === selected.id ? "true" : undefined
                      }
                      aria-label={tr(
                        "Play moment at {0}, {1}, {2} seconds, {3}{4}, {5} of {6}",
                        stamp,
                        camera,
                        clip.durationSeconds,
                        ai ? tr("AI suggestion,") + " " : "",
                        identity,
                        position + 1,
                        sequence.length,
                      )}
                      disabled={demo}
                      onClick={() => {
                        setSelectedId(clip.id);
                        setOpen(clip);
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key !== "ArrowRight" &&
                          event.key !== "ArrowLeft"
                        )
                          return;
                        event.preventDefault();
                        const next =
                          position + (event.key === "ArrowRight" ? 1 : -1);
                        if (!sequence[next]) return;
                        setSelectedId(sequence[next].clip.id);
                        const target =
                          next > position
                            ? event.currentTarget.nextElementSibling
                            : event.currentTarget.previousElementSibling;
                        if (target instanceof HTMLButtonElement) target.focus();
                      }}
                    >
                      <Thumbnail clip={clip} demo={demo} />
                      <strong>
                        {!demo && <Play size={13} aria-hidden />}
                        <time dateTime={clip.startedAt}>{stamp}</time> ·{" "}
                        {clip.durationSeconds}s
                      </strong>
                      <span>{camera}</span>
                      <span className={ai ? s.ai : undefined}>
                        {ai && tr("AI suggestion ·") + " "}
                        {identity}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <MomentPreview
              selected={selected}
              camera={cameraFor(selected).name}
              animals={animals}
              demo={demo}
              onPlay={() => setOpen(selected)}
            />
          )}
          {moments.some((m) => eventKind(m.clip) === "feed") && (
            <p className={s.note}>
              {tr(
                "Feed windows show clips around a planned feed. Dispensing and intake are unverified.",
              )}
            </p>
          )}
        </>
      )}
      {!subject && !demo && <FeedHistory items={feeds} devices={devices} />}
      {open && !demo && (
        <MomentDialog
          recording={open}
          pets={pets}
          editable={editable}
          onSaved={onSaved}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
