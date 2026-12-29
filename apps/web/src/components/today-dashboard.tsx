"use client";
import { compactMoments } from "@/lib/routine-moments";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import { useMinuteClock } from "./use-minute-clock";
import useSWR from "swr";
import Link from "next/link";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Film,
  PawPrint,
  Sparkles,
} from "lucide-react";
import {
  momentAnimalIds,
  type Device,
  type Pet,
  type Recording,
} from "@/lib/types";
import {
  matchesEvent,
  hasSuggestedIdentity,
  needsIdentityReview,
} from "@/lib/moment-activity";
import { calendarDay } from "@/lib/calendar-day";
import { demoDevices, demoPets, demoRecordings } from "@/lib/demo";
import { useDates } from "./date-preferences";
import { FeedingWarnings } from "./feeding-warnings";
import { MomentGrid } from "./moment-grid";
import type { FeedReceipt, ScheduleSnapshot } from "@/lib/manual-feed";
import { activitySchedule } from "@/lib/activity-schedule";
import { ActivityTimeline } from "./activity-timeline";
import {
  activityLanes,
  activityMinute,
  activityView,
  fullDay,
  minuteLabel,
  ranges,
  type ActivityRange,
  type LaneMode,
} from "@/lib/activity-lanes";
import { Button } from "./ui/button";
type Day = {
  recordings: Recording[];
  pets: Pet[];
  devices: Device[];
  canEdit: boolean;
  feeds?: FeedReceipt[];
};

export function TodayDashboard({
  demo = false,
  pet,
  device,
  onSaved,
}: {
  demo?: boolean;
  pet?: Pet;
  device?: {
    id: string;
    feedingPlans?: ScheduleSnapshot["feedingPlans"];
    showRecent: () => void;
  };
  onSaved?: () => Promise<unknown>;
}) {
  const tr = useTranslate();

  const { preferences, date, ready } = useDates(),
    now = useMinuteClock(),
    [chosen, setChosen] = useState<string | null>(null),
    [range, setRange] = useState(fullDay),
    [mode, setMode] = useState<LaneMode>(pet ? "cameras" : "pets"),
    [filter, setFilter] = useState(""),
    [lane, setLane] = useState<string>(),
    [visible, setVisible] = useState(12);
  const today = calendarDay(now, preferences.timeZone);
  const sampleDay = demo
    ? calendarDay(demoRecordings[0].startedAt, preferences.timeZone)
    : null;
  const day = chosen ?? sampleDay ?? today;
  const scoped = !!(pet || device);
  const deviceQuery = device
    ? "&deviceId=" + encodeURIComponent(device.id)
    : "";
  const {
    data: remote,
    error,
    mutate,
  } = useSWR<Day>(
    !demo && ready
      ? `/api/v1/day?date=${day}&timeZone=${encodeURIComponent(preferences.timeZone)}${deviceQuery}`
      : null,
    async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw Error(tr("Could not load this day."));
      return r.json();
    },
    { refreshInterval: 15000 },
  );
  const data = demo
    ? {
        recordings: demoRecordings.filter(
          (r) => calendarDay(r.startedAt, preferences.timeZone) === day,
        ),
        pets: demoPets,
        devices: demoDevices,
        canEdit: false,
        feeds: [],
      }
    : remote;
  const [expanded, setExpanded] = useState(false);
  const events = (data?.recordings ?? []).filter(
    (r) =>
      (!device || r.deviceId === device.id) &&
      (!pet || momentAnimalIds(r).includes(pet.id)),
  );

  const view = activityView(
    !pet && filter ? events.filter((r) => matchesEvent(r, filter)) : events,
    range,
    preferences.timeZone,
  );
  const row =
    lane && data
      ? activityLanes(mode, view.moments, data.pets, data.devices).find(
          (r) => r.id === lane,
        )
      : undefined;
  const allClips = (row?.moments ?? view.moments).map((m) => m.clip).reverse();
  const summary = compactMoments(allClips);
  const filtered = expanded || pet ? allClips : summary;
  function selectLane(next?: string) {
    setLane(next);
    setVisible(12);
  }
  const { start, zoom } = range;
  const minuteOfDay = activityMinute(preferences.timeZone);
  const feeds =
    pet || (filter && filter !== "feed")
      ? []
      : data?.feeds?.filter((feed) => {
          if (device && feed.deviceId !== device.id) return false;
          const minute = minuteOfDay(Date.parse(feed.requestedAt));
          return minute >= start && minute < start + ranges[zoom];
        });
  const twelve = preferences.clock === "12";
  const heading =
    zoom === 0
      ? tr("Moments from the day")
      : minuteLabel(start, twelve) +
        "–" +
        minuteLabel(start + ranges[zoom], twelve);
  function updateRange(next: ActivityRange) {
    setLane(undefined);
    if (next.start < 0 || next.start >= 1440) {
      moveDay(next.start < 0 ? -1 : 1);
      setRange({
        ...next,
        start: next.start < 0 ? 1440 - ranges[next.zoom] : 0,
      });
    } else setRange(next);
    setVisible(12);
  }
  async function saved() {
    await Promise.all([mutate(), onSaved?.()]);
  }
  const confirmed = new Set(
    events.filter((r) => !hasSuggestedIdentity(r)).flatMap(momentAnimalIds),
  );
  const petCount = data?.pets.filter((p) => confirmed.has(p.id)).length ?? 0;
  const cameraCount = new Set(events.map((r) => r.deviceId)).size;
  const toReview = events.filter(needsIdentityReview).length;
  function pickDay(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return;
    setChosen(value === today && !demo ? null : value);
    setRange(fullDay);
    setLane(undefined);
    setVisible(12);
  }
  function moveDay(amount: number) {
    pickDay(
      new Date(Date.parse(day + "T12:00:00Z") + amount * 86400000)
        .toISOString()
        .slice(0, 10),
    );
  }
  const navigation = (
    <div className="day-navigation">
      <div className="day-controls">
        <Button
          variant="outline"
          size="icon"
          aria-label={tr("Previous day")}
          onClick={() => moveDay(-1)}
        >
          <ChevronLeft />
        </Button>
        <label>
          <span className="sr-only">{tr("Choose day")}</span>
          <input
            aria-label={tr("Choose day")}
            type="date"
            value={day}
            max={today}
            onChange={(e) => pickDay(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          size="icon"
          aria-label={tr("Next day")}
          disabled={day >= today}
          onClick={() => moveDay(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      {day !== today && !demo && (
        <Button variant="ghost" onClick={() => pickDay(today)}>
          {tr("Today")}
        </Button>
      )}
    </div>
  );
  return (
    <section className="today-page">
      {!demo && !scoped && <FeedingWarnings />}
      {scoped ? (
        <div className="profile-section-heading pet-day-heading">
          <h2>
            {pet ? tr("{0}’s daily activity", pet.name) : tr("Daily activity")}
          </h2>
          {device && (
            <Button variant="ghost" onClick={device.showRecent}>
              {tr("Last 24 hours")}
            </Button>
          )}
          {navigation}
        </div>
      ) : (
        <header className="page-heading">
          <div>
            <p className="eyebrow">{tr("THEIR DAY, TOGETHER")}</p>
            <h1>
              {day === today
                ? tr("Today")
                : date(day, { weekday: "long", day: "numeric", month: "long" })}
            </h1>
          </div>
          {navigation}
        </header>
      )}
      {demo && sampleDay && (
        <div className="demo-banner">
          <span>
            {tr(
              "You’re looking around a sample day. Events and pets shown here are illustrative.",
            )}
          </span>
          {day !== sampleDay && (
            <Button
              variant="outline"
              onClick={() => {
                setFilter("");
                pickDay(sampleDay);
              }}
            >
              {tr("Return to sample day")}
            </Button>
          )}
        </div>
      )}
      {error ? (
        <p role="alert">
          {tr("Could not load this day. Refresh to try again.")}
        </p>
      ) : !data ? (
        <p role="status">{tr("Loading the day…")}</p>
      ) : (
        <>
          {!scoped && (
            <div className="today-kpis">
              {[
                {
                  label: tr("Moments"),
                  value: events.length,
                  Icon: Film,
                },
                {
                  label: tr("Pets seen"),
                  value: petCount,
                  Icon: PawPrint,
                },
                {
                  label: tr("Active cameras"),
                  value: cameraCount,
                  Icon: Camera,
                },
                {
                  label: tr("AI to review"),
                  value: toReview,
                  Icon: Sparkles,
                },
              ].map(({ label, value, Icon }) => {
                const content = (
                  <>
                    <span className="today-kpi-icon">
                      <Icon size={21} />
                    </span>
                    <div>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  </>
                );
                return Icon === Sparkles && !demo ? (
                  <Link
                    key={label}
                    className="today-kpi-link"
                    href={`/app/training?date=${day}`}
                    aria-label={tr(
                      "Review {0} AI guesses from {1}",
                      value,
                      date(day),
                    )}
                  >
                    {content}
                  </Link>
                ) : (
                  <article
                    key={label}
                    title={
                      label === "Pets seen"
                        ? tr("Pets with confirmed sightings")
                        : label === "Active cameras"
                          ? tr("Cameras with saved moments")
                          : undefined
                    }
                  >
                    {content}
                  </article>
                );
              })}
            </div>
          )}
          <ActivityTimeline
            key={day}
            view={view}
            feeds={feeds}
            schedule={
              device
                ? activitySchedule(device.feedingPlans, range, { day })
                : undefined
            }
            mode={pet ? "cameras" : mode}
            onMode={
              scoped
                ? undefined
                : (next) => {
                    setMode(next);
                    selectLane();
                  }
            }
            onLane={scoped ? undefined : selectLane}
            activeLane={row?.id}
            onRange={updateRange}
            pets={data.pets}
            devices={data.devices}
            subject={pet}
            allowNextDay={day < today}
            editable={data.canEdit}
            onSaved={saved}
            demo={demo}
          />
          {!scoped && (
            <section className="profile-panel today-events">
              <div className="profile-section-heading">
                <h2 aria-live="polite">
                  {row
                    ? (mode === "pets" && !row.pet
                        ? tr("Other moments")
                        : row.name) +
                      " · " +
                      tr(
                        filtered.length === 1 ? "{0} moment" : "{0} moments",
                        filtered.length,
                      )
                    : heading}
                </h2>
                {row && (
                  <Button variant="outline" onClick={() => selectLane()}>
                    {tr("Show all moments in range")}
                  </Button>
                )}
                <label>
                  <span className="sr-only">{tr("Event type")}</span>
                  <select
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setLane(undefined);
                      setVisible(12);
                    }}
                  >
                    <option value="">{tr("All events")}</option>
                    <option value="animal">{tr("Animals")}</option>
                    <option value="person">{tr("People")}</option>
                    <option value="vehicle">{tr("Vehicles")}</option>
                    <option value="motion">{tr("Other movement")}</option>
                    <option value="feed">{tr("Feed windows")}</option>
                  </select>
                </label>
              </div>
              {!pet && summary.length < allClips.length && (
                <button
                  className="secondary-button"
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? tr("Group routine clips") : tr("Show all clips")}
                </button>
              )}
              {!filtered.length ? (
                <div className="today-empty">
                  <Clock3 size={30} />
                  <h3>{tr("A quiet stretch")}</h3>
                  <p>{tr("No saved events match this day and selection.")}</p>
                </div>
              ) : (
                <MomentGrid
                  key={JSON.stringify([day, row?.id, filter])}
                  recordings={filtered.slice(0, visible)}
                  devices={data.devices}
                  pets={data.pets}
                  editable={data.canEdit}
                  onSaved={saved}
                  demo={demo}
                  singleDay
                />
              )}
              {filtered.length > visible && (
                <Button
                  variant="outline"
                  onClick={() => setVisible((n) => n + 20)}
                >
                  {tr("Show more events")}
                </Button>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}
