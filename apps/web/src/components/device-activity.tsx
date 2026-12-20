"use client";
import { useMemo, useState } from "react";
import { activityView, fullDay } from "@/lib/activity-lanes";
import type { Device, Pet, Recording } from "@/lib/types";
import { useDates } from "./date-preferences";
import { useMinuteClock } from "./use-minute-clock";
import { activitySchedule } from "@/lib/activity-schedule";
import type { ScheduleSnapshot } from "@/lib/manual-feed";
import { ActivityTimeline } from "./activity-timeline";

export function DeviceActivity({
  device,
  feedingPlans,
  recordings,
  pets,
  editable,
  onSaved,
}: {
  device: Device;
  feedingPlans?: ScheduleSnapshot["feedingPlans"];
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { preferences } = useDates();
  const rollingFrom = useMinuteClock() - 86400000;
  const [range, setRange] = useState(fullDay);
  const schedule = useMemo(
    () =>
      activitySchedule(feedingPlans, range, {
        rollingFrom,
        timeZone: preferences.timeZone,
      }),
    [feedingPlans, range, rollingFrom, preferences.timeZone],
  );
  const view = activityView(
    recordings,
    range,
    preferences.timeZone,
    rollingFrom,
  );
  return (
    <ActivityTimeline
      view={view}
      mode="pets"
      schedule={schedule}
      onRange={setRange}
      pets={pets}
      devices={[device]}
      editable={editable}
      onSaved={onSaved}
    />
  );
}
