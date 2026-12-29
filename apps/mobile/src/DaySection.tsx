import { useTranslate } from "./language";
import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Clock3, PawPrint, Wifi, X } from "lucide-react-native";
import {
  fullDay,
  minuteLabel,
  panWindow,
  ranges,
  zoomAround,
  type ActivityGroup,
  type ActivityMarker,
  type ActivityRange,
  type LaneMode,
} from "../../web/src/lib/activity-lanes";
import type { ScheduleSnapshot } from "../../web/src/lib/manual-feed";
import { activitySchedule } from "../../web/src/lib/activity-schedule";
import type { Pet, Device } from "./api";
import type { DateFormats } from "./dates";
import { moveDay } from "./calendar";
import { useResource } from "./resource";
import { compactMoments } from "../../web/src/lib/routine-moments";
import { Action, ui, RequestState } from "./ui";
import {
  dayActivity,
  dayPath,
  initialActivityDay,
  notificationClip,
  type Filter,
  type Day,
} from "./day-activity";
import { DailyStats, Segments } from "./DayControls";
import { DateNavigation, Step } from "./DateNavigation";
import { LaneRows } from "./LaneRows";
import { MomentList } from "./MomentList";

type Props = {
  formats: DateFormats;
  revision?: number;
  initialDay?: string;
  initialMomentId?: string;
  pet?: Pet;
  device?: Device;
  feedingPlans?: ScheduleSnapshot["feedingPlans"];
  onSaved?: () => Promise<void>;
};

export function DaySection({
  formats,
  revision,
  initialDay,
  initialMomentId,
  pet,
  device,
  feedingPlans,
  onSaved,
}: Props) {
  const tr = useTranslate();

  const [chosen, setChosen] = useState(() =>
    initialActivityDay(formats.currentDay(), initialDay),
  );
  const [requested, setRequested] = useState(
    device ? initialMomentId : undefined,
  );
  const [range, setRange] = useState(fullDay);
  const [homeMode, setMode] = useState<LaneMode>("pets");
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const [lane, setLane] = useState<string | null>(null);
  function clearSelection() {
    setLane(null);
    setGroup(null);
  }
  const [expanded, setExpanded] = useState(false);
  const [paused, setPaused] = useState(false);
  const day = chosen ?? formats.currentDay();
  const resource = useResource<Day>(
    formats.ready ? dayPath(day, formats.timeZone) : null,
  );
  const { data, refresh } = resource;

  useEffect(() => {
    if (!revision) return;
    void refresh();
  }, [revision, refresh]);

  useEffect(() => {
    if (paused || chosen) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 30000);
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [refresh, paused, chosen]);

  function pickDay(value: string, window = fullDay) {
    if (value > formats.currentDay()) return;
    setRequested(undefined);
    setChosen(value === formats.currentDay() ? null : value);
    setRange(window);
    clearSelection();
  }
  function changeRange(next: ActivityRange) {
    setRequested(undefined);
    if (next.start < 0 || next.start >= 1440) {
      const back = next.start < 0;
      pickDay(moveDay(day, back ? -1 : 1), {
        zoom: next.zoom,
        start: back ? 1440 - ranges[next.zoom] : 0,
      });
    } else {
      setRange(next);
      clearSelection();
    }
  }
  function select(laneId: string, marker: ActivityMarker) {
    setLane(null);
    setRequested(undefined);
    setGroup((current) =>
      current?.laneId === laneId && current.clipIds.has(marker.moment.clip.id)
        ? null
        : { laneId, clipIds: new Set(marker.clips.map((c) => c.id)) },
    );
  }
  const date = (
    <DateNavigation
      day={day}
      formats={formats}
      onChange={pickDay}
      title={
        pet
          ? tr("{0}’s daily activity", pet.name)
          : device
            ? tr("Daily activity")
            : undefined
      }
    />
  );
  const scope = pet || device;
  // useResource removes data on a date or time zone change. An existing
  // empty day remains valid while polling, including its feeding schedule.
  if (!data)
    return (
      <>
        {date}
        {resource.error ? (
          <RequestState resource={resource} name="daily activity" />
        ) : (
          <>
            {!scope && <DailyStats day={day} canEdit={false} />}
            <Text accessibilityLiveRegion="polite" style={ui.muted}>
              {tr("Loading the day…")}
            </Text>
          </>
        )}
      </>
    );

  const summary = compactMoments(data.recordings);
  const showAll = expanded || pet || requested;
  const {
    rows: sourceRows,
    stats,
    view,
    feeds,
    mode,
  } = dayActivity(
    showAll ? data : { ...data, recordings: summary },
    range,
    formats.timeZone,
    homeMode,
    filter,
    pet,
    device,
  );
  const rows = sourceRows.map((row) =>
    mode === "pets" && !row.pet ? { ...row, name: tr("Other moments") } : row,
  );
  const current = rows.find((row) => row.id === (lane ?? group?.laneId));
  const selection = lane
    ? current?.moments
    : group &&
      current?.moments.filter(({ clip }) => group.clipIds.has(clip.id));
  const selected = selection?.length ? selection : null;
  const clips = (selected ?? view.moments).map((m) => m.clip).reverse();
  const linked = notificationClip(clips, device?.id, requested);
  const { start, zoom } = range;
  const span = ranges[zoom];
  const twelve = formats.clock === "12";
  const period =
    minuteLabel(start, twelve) + " – " + minuteLabel(start + span, twelve);
  const schedule = device ? activitySchedule(feedingPlans, range, { day }) : [];
  return (
    <>
      {date}
      {requested && !linked && (
        <Text accessibilityRole="alert" style={ui.muted}>
          {tr(
            "This moment is no longer available on this device for the selected day.",
          )}
        </Text>
      )}
      {!scope && <DailyStats stats={stats} day={day} canEdit={data.canEdit} />}
      <View style={[ui.card, styles.panel]}>
        <Text style={styles.heading}>{tr("Activity timeline")}</Text>
        {!scope && (
          <Segments<LaneMode>
            label={tr("Group activity by")}
            options={[
              ["pets", tr("Pets"), PawPrint],
              ["cameras", tr("Devices"), Wifi],
            ]}
            value={mode}
            onSelect={(value) => {
              setMode(value);
              clearSelection();
            }}
          />
        )}
        <Segments
          label={tr("Time range")}
          options={[
            [0, tr("Full day")],
            [1, tr("6 hours")],
            [2, tr("1 hour")],
            [3, tr("15 min")],
          ]}
          value={zoom}
          onSelect={(level) => {
            if (level !== zoom) {
              const pivot =
                selected?.[0]?.minute ??
                view.moments.at(-1)?.minute ??
                start + span / 2;
              changeRange(zoomAround(level, pivot));
            }
          }}
        />
        {zoom > 0 && (
          <View style={styles.bar}>
            <Step
              direction="prev"
              label={tr("Earlier")}
              onPress={() => changeRange(panWindow(range, -1))}
            />
            <Text style={[ui.link, { flexShrink: 1 }]}>{period}</Text>
            <Step
              direction="next"
              label={tr("Later")}
              disabled={day === formats.currentDay() && start + span === 1440}
              onPress={() => changeRange(panWindow(range, 1))}
            />
          </View>
        )}
        <View style={[styles.bar, { justifyContent: "flex-start" }]}>
          <Clock3 size={14} color="#53695b" />
          <Text style={styles.caption}>{formats.timeZone}</Text>
        </View>
        {(view.moments.length > 0 || schedule.length > 0) && (
          <LaneRows
            schedule={schedule}
            rows={rows}
            mode={mode}
            range={range}
            group={group}
            lane={lane}
            selectLane={(id) => {
              setGroup(null);
              setRequested(undefined);
              setLane((old) => (old === id ? null : id));
            }}
            formats={formats}
            select={select}
          />
        )}
        {!view.moments.length && (
          <Text style={ui.muted}>
            {pet
              ? tr("No sightings of {0} in this period.", pet.name)
              : tr("No moments for this selection.")}
          </Text>
        )}
        {!!feeds.length && <Text style={ui.link}>{tr("Manual feeds")}</Text>}
        {feeds.map((feed) => (
          <View key={feed.id}>
            <Text style={ui.muted}>
              {formats.time(feed.requestedAt)} ·{" "}
              {data.devices.find((d) => d.id === feed.deviceId)?.name ??
                tr("Previous device")}
            </Text>
            <Text style={feed.needsCheck ? ui.error : ui.link}>
              {feed.summary}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.bar}>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={styles.heading}
        >
          {selected && current
            ? current.name +
              " · " +
              selected.length +
              (selected.length === 1 ? " " + tr("moment") : " " + tr("moments"))
            : zoom
              ? period
              : tr("Moments from the day")}
        </Text>
        {selected && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("Show all moments in range")}
            style={styles.reset}
            onPress={clearSelection}
          >
            <X size={16} color="#245643" />
            <Text style={ui.link}>{tr("Clear")}</Text>
          </Pressable>
        )}
      </View>
      {!pet && !selected && (
        <Segments<Filter>
          label={tr("Event type")}
          value={filter}
          options={[
            ["all", tr("All events")],
            ["animal", tr("Animals")],
            ["person", tr("People")],
            ["vehicle", tr("Vehicles")],
            ["motion", tr("Motion")],
            ["feed", tr("Feed windows")],
          ]}
          onSelect={(value) => {
            setRequested(undefined);
            setFilter(value);
            clearSelection();
          }}
        />
      )}
      {!pet && !requested && summary.length < data.recordings.length && (
        <Action
          title={expanded ? tr("Group routine clips") : tr("Show all clips")}
          onPress={() => {
            clearSelection();
            setExpanded(!expanded);
          }}
        />
      )}
      <MomentList
        key={[
          day,
          mode,
          range.zoom,
          range.start,
          filter,
          lane,
          group?.laneId,
          group?.clipIds.values().next().value,
        ].join("/")}
        clips={clips}
        pets={data.pets}
        devices={data.devices}
        formats={formats}
        group={!!selected && !!group}
        initialClip={linked}
        onPlaying={(playing) => {
          setRequested(undefined);
          setPaused(playing);
        }}
        editable={data.canEdit}
        onSaved={async () => {
          await Promise.all([refresh(), onSaved?.()]);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 12, gap: 10 },
  bar: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
    alignItems: "center",
  },
  heading: { fontSize: 18, fontWeight: "700", color: "#253e36", flexShrink: 1 },
  caption: { fontSize: 12, color: "#53695b" },
  reset: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
  },
});
