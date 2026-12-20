"use client";
import { readingPeriod } from "@/lib/reading-time";
import { useMinuteClock } from "./use-minute-clock";
import { useDates } from "./date-preferences";
import useSWR from "swr";
type Reading = {
  deviceId: string;
  waterPercent: number | null;
  todayWaterMl: number | null;
  todayDrinkCount: number | null;
  online: boolean | null;
  stale: boolean;
  capturedAt: string;
};
export function FountainReading({
  deviceId,
  householdId,
  demo = false,
  compact = false,
}: {
  deviceId: string;
  householdId?: string;
  demo?: boolean;
  compact?: boolean;
}) {
  const { dateTime, preferences } = useDates();
  const now = useMinuteClock();
  const { data, error, isLoading } = useSWR<{ readings: Reading[] }>(
    demo || !householdId ? null : ["fountain-readings", householdId],
    async () => {
      const r = await fetch("/api/v1/telemetry");
      if (!r.ok) throw new Error("Could not load fountain readings.");
      return r.json();
    },
    { refreshInterval: 60000, shouldRetryOnError: false },
  );
  const reading = demo
    ? {
        deviceId,
        waterPercent: 82,
        todayWaterMl: 176,
        todayDrinkCount: 7,
        online: true,
        stale: false,
        capturedAt: "",
      }
    : data?.readings.find((r) => r.deviceId === deviceId);
  if (isLoading && !reading)
    return (
      <p className="telemetry-note" role="status">
        Loading water readings…
      </p>
    );
  if (error && !reading)
    return <p className="telemetry-note">Fountain readings are unavailable.</p>;
  if (!reading)
    return (
      <p className="telemetry-note">
        Connect the fountain adapter to see water readings.
      </p>
    );
  const period = readingPeriod(
    reading.capturedAt,
    now,
    preferences.timeZone,
    reading.stale || reading.online === false || !!error,
  );
  const current = !demo && period === "current";
  const drinks = reading.todayDrinkCount;
  return (
    <div className="fountain-reading">
      <small className="reading-time">
        {demo ? (
          "Sample reading"
        ) : period === "unknown" ? (
          "Reading time unknown"
        ) : (
          <>
            {current ? "Updated" : "Recorded"}{" "}
            <time dateTime={reading.capturedAt}>
              {dateTime(reading.capturedAt)}
            </time>
          </>
        )}
        {drinks != null && ` · ${drinks} ${drinks === 1 ? "drink" : "drinks"}`}
      </small>
      <div>
        <strong>
          {reading.todayWaterMl ?? "—"}
          {reading.todayWaterMl != null && <small> ml</small>}
        </strong>
        <span>{current ? "drunk today" : "water drunk"}</span>
      </div>
      <div>
        <strong>
          {reading.waterPercent ?? "—"}
          {reading.waterPercent != null && <small>%</small>}
        </strong>
        <span>{current ? "water remaining" : "tank level"}</span>
      </div>
      {!demo && (!compact || !current) && (
        <small className="reading-status">
          {error
            ? "Refresh failed"
            : reading.online === false
              ? "Offline"
              : current
                ? "PETLIBRO cloud"
                : "No current reading"}
          {!compact && !current && " · Last saved values from PETLIBRO"}
        </small>
      )}
    </div>
  );
}
