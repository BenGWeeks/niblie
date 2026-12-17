"use client";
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
}: {
  deviceId: string;
  householdId?: string;
  demo?: boolean;
}) {
  const {time}=useDates();
  const { data, error } = useSWR<{ readings: Reading[] }>(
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
  if (error)
    return <p className="telemetry-note">Fountain readings are unavailable.</p>;
  if (!reading)
    return (
      <p className="telemetry-note">
        Connect the fountain adapter to see water readings.
      </p>
    );
  return (
    <div className="fountain-reading">
      <div>
        <strong>
          {reading.todayWaterMl ?? "—"}
          <small> ml</small>
        </strong>
        <span>drunk today{demo ? " · sample" : ""}</span>
      </div>
      <div>
        <strong>
          {reading.waterPercent ?? "—"}
          <small>%</small>
        </strong>
        <span>water remaining</span>
      </div>
      <p>
        {reading.stale
          ? "Last known reading"
          : reading.online === true
            ? "Online"
            : reading.online === false
              ? "Offline"
              : "Status unavailable"}{" "}
        · {demo ? "Illustrative readings" : "PETLIBRO cloud"}
        {reading.todayDrinkCount !== null
          ? ` · ${reading.todayDrinkCount} drinks today`
          : ""}
      </p>
      {!demo && (
        <small>
          Updated{" "}
          {time(reading.capturedAt)}
          {reading.stale ? " · refresh overdue" : ""}
        </small>
      )}
    </div>
  );
}
