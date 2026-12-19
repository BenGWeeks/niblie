"use client";
import { useEffect, useState } from "react";
import { activityView, fullDay, type LaneMode } from "@/lib/activity-lanes";
import type { Device, Pet, Recording } from "@/lib/types";
import { useDates } from "./date-preferences";
import { ActivityTimeline } from "./activity-timeline";

export function DeviceActivity({
  device,
  recordings,
  pets,
  editable,
  onSaved,
}: {
  device: Device;
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { preferences } = useDates();
  const [now, setNow] = useState(() => Date.now());
  const [mode, setMode] = useState<LaneMode>("pets");
  const [range, setRange] = useState(fullDay);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const view = activityView(
    recordings,
    range,
    preferences.timeZone,
    now - 86400000,
  );
  return (
    <ActivityTimeline
      view={view}
      mode={mode}
      onMode={setMode}
      onRange={setRange}
      pets={pets}
      devices={[device]}
      editable={editable}
      onSaved={onSaved}
    />
  );
}
