"use client";
import { AlertCircle, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import useSWR from "swr";
import {
  feedAlertTitle,
  type FeedBanners,
  type FeedCheck,
  type FeedReport,
} from "@/lib/manual-feed";
import { useDates } from "./date-preferences";
import { Button } from "./ui/button";

const path = "/api/v1/notifications/feeding";
type Failure = Pick<FeedReport, "name" | "time" | "capturedAt" | "output"> & {
  deviceId?: string;
};

export function FeedWarning(
  report: (Failure | FeedCheck) & { action?: ReactNode },
) {
  const { dateTime } = useDates();
  const { deviceId, action } = report;
  const manual = "requestedAt" in report;
  const { capturedAt, output } = manual ? {} : report;
  const checked =
    capturedAt && Number.isFinite(Date.parse(capturedAt)) ? capturedAt : null;
  return (
    <div className="inline-error feed-warning" role="alert">
      <AlertCircle size={21} aria-hidden />
      <div>
        <strong>{feedAlertTitle(report)}</strong>
        {manual ? (
          <p>
            Manual feed requested {dateTime(report.requestedAt)}. Check the
            feeder and bowl before sending more.
          </p>
        ) : (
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
        )}
      </div>
      {deviceId && (
        <span className="feed-warning-actions">
          <Link href={`/app/devices/${deviceId}`}>View feeder</Link>
          {action}
        </span>
      )}
    </div>
  );
}

export function FeedingWarnings({
  showDismissed = false,
}: {
  showDismissed?: boolean;
}) {
  const { dateTime } = useDates();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [undo, setUndo] = useState<string>();
  const { data, error, mutate } = useSWR<FeedBanners>(
    path,
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw Error("Feeding alerts unavailable");
      return response.json();
    },
    { refreshInterval: 30000 },
  );
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  async function changeBanner(alertId: string, dismissed: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await mutate(
        async () => {
          const response = await fetch(path, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ alertId, dismissed }),
          });
          if (!response.ok) throw new Error("Couldn’t update this alert.");
          return response.json();
        },
        { revalidate: false },
      );
      setUndo(dismissed ? alertId : undefined);
    } catch {
      setMessage(
        "Couldn’t update this alert. Check the latest reports and try again.",
      );
      await mutate();
    } finally {
      setBusy(false);
    }
  }
  const visible = [...(data?.checks ?? []), ...(data?.alerts ?? [])];
  const hidden = data?.dismissed ?? [];
  const lastDismissed = hidden.find((r) => r.alertId === undo);
  const count = showDismissed ? hidden.length : visible.length;
  if (!count && !error && !message && !lastDismissed) return null;
  return (
    <section
      className={
        showDismissed ? "household-alerts profile-panel" : "household-alerts"
      }
      aria-labelledby="household-alerts-title"
    >
      <h2 id="household-alerts-title" className={count ? undefined : "sr-only"}>
        {showDismissed ? "Dismissed alerts" : "Household alerts"}
      </h2>
      {(message || error) && (
        <p role="status">{message || "Couldn’t refresh feeding alerts."}</p>
      )}
      {lastDismissed && (
        <div className="feed-warning-actions" role="status">
          Alert dismissed for you.
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void changeBanner(lastDismissed.alertId, false)}
          >
            <Undo2 size={16} aria-hidden /> Undo
          </Button>
        </div>
      )}
      {showDismissed ? (
        <>
          <p>Hidden for you only. Any required bowl checks still apply.</p>
          {hidden.map((report) => {
            const at =
              "requestedAt" in report ? report.requestedAt : report.capturedAt;
            return (
              <div className="dismissed-feed" key={report.alertId}>
                <div>
                  <strong>{feedAlertTitle(report)}</strong>
                  <p>{at ? dateTime(at) : "Time unknown"}</p>
                </div>
                <Button
                  variant="outline"
                  disabled={busy}
                  aria-label={"Restore alert for " + report.name}
                  onClick={() => void changeBanner(report.alertId, false)}
                >
                  <Undo2 size={16} aria-hidden /> Restore
                </Button>
              </div>
            );
          })}
        </>
      ) : (
        visible.map((report) => {
          const { alertId } = report;
          return (
            <FeedWarning
              key={alertId ?? ("id" in report ? report.id : report.deviceId)}
              {...report}
              action={
                alertId && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    aria-label={"Dismiss alert for " + report.name}
                    title="Hide this alert for your account only"
                    onClick={() => void changeBanner(alertId, true)}
                  >
                    <X size={16} aria-hidden /> Dismiss
                  </Button>
                )
              }
            />
          );
        })
      )}
    </section>
  );
}
