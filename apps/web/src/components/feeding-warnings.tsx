"use client";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import type { FeedCheck, FeedReport } from "@/lib/manual-feed";
import { useDates } from "./date-preferences";

export function FeedWarning({
  name,
  time,
  capturedAt,
  output,
  deviceId,
}: Pick<FeedReport, "name" | "time" | "capturedAt" | "output"> & {
  deviceId?: string;
}) {
  const { dateTime } = useDates();
  const checked =
    capturedAt && Number.isFinite(Date.parse(capturedAt)) ? capturedAt : null;
  return (
    <div className="inline-error feed-warning" role="alert">
      <AlertCircle size={21} aria-hidden />
      <div>
        <strong>
          {name} · {output ? output.summary : time + " feed reported failed"}
        </strong>
        <p>
          {output
            ? "Check the bowl and feeder."
            : "Saved report. Check the feeder and food supply."}{" "}
          {checked ? (
            <>
              {output ? "Reported locally" : "Last checked"}{" "}
              <time dateTime={checked}>{dateTime(checked)}</time>.
            </>
          ) : (
            "Last check time unknown."
          )}
        </p>
      </div>
      {deviceId && <Link href={`/app/devices/${deviceId}`}>View feeder</Link>}
    </div>
  );
}

export function FeedingWarnings() {
  const { dateTime } = useDates();
  const { data, error } = useSWR<{
    alerts: FeedReport[];
    checks?: FeedCheck[];
  }>(
    "/api/v1/notifications/feeding",
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw Error("Feeding alerts unavailable");
      return response.json();
    },
    { refreshInterval: 30000 },
  );
  if (!error && !data?.alerts.length && !data?.checks?.length) return null;
  return (
    <section
      className="household-alerts"
      aria-labelledby="household-alerts-title"
    >
      <h2 id="household-alerts-title">Household alerts</h2>
      {error && <p role="status">Couldn’t refresh feeding alerts.</p>}
      {data?.checks?.map((check) => (
        <div className="inline-error feed-warning" role="alert" key={check.id}>
          <AlertCircle size={21} aria-hidden />
          <div>
            <strong>
              {check.name} · {check.summary}
            </strong>
            <p>
              Manual feed requested {dateTime(check.requestedAt)}. Check the
              feeder and bowl before sending more.
            </p>
          </div>
          <Link href={`/app/devices/${check.deviceId}`}>View feeder</Link>
        </div>
      ))}
      {data?.alerts.map((alert) => (
        <FeedWarning key={alert.deviceId} {...alert} />
      ))}
    </section>
  );
}
