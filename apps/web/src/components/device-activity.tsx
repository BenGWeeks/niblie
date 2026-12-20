"use client";
import { useTranslate } from "@/components/language";

import { useMemo, useState } from "react";
import { activityView, fullDay } from "@/lib/activity-lanes";
import type { Device, Pet, Recording } from "@/lib/types";
import { useDates } from "./date-preferences";
import { useMinuteClock } from "./use-minute-clock";
import { activitySchedule } from "@/lib/activity-schedule";
import type { ScheduleSnapshot } from "@/lib/manual-feed";
import { ActivityTimeline } from "./activity-timeline";
import { TodayDashboard } from "./today-dashboard";
import { Button } from "./ui/button";

type Props = {
  device: Device;
  feedingPlans?: ScheduleSnapshot["feedingPlans"];
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
};

export function DeviceActivity(props: Props) {
  const tr = useTranslate();

  const [recent, setRecent] = useState(false);
  if (!recent) {
    return (
      <div className="device-activity">
        <TodayDashboard
          device={{
            id: props.device.id,
            feedingPlans: props.feedingPlans,
            showRecent: () => setRecent(true),
          }}
          onSaved={props.onSaved}
        />
      </div>
    );
  }
  return (
    <div className="device-activity">
      <div className="profile-section-heading pet-day-heading">
        <h2>{tr("Last 24 hours")}</h2>
        <Button variant="ghost" onClick={() => setRecent(false)}>
          {tr("Today")}
        </Button>
      </div>
      <RecentActivity {...props} />
    </div>
  );
}

function RecentActivity({
  device,
  feedingPlans,
  recordings,
  pets,
  editable,
  onSaved,
}: Props) {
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
