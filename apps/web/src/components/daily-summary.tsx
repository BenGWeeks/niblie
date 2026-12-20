"use client";
import { useTranslate } from "@/components/language";

import useSWR from "swr";
import { HeartPulse, Sparkles, PawPrint } from "lucide-react";
import { useDates } from "./date-preferences";

function Highlight({ text }: { text: string | null }) {
  const tr = useTranslate();

  if (!text) return null;
  return (
    <p>
      <Sparkles
        className="inline-block align-middle"
        size={15}
        aria-hidden="true"
      />{" "}
      <strong>{tr("AI highlight")}</strong> · {text}
    </p>
  );
}

export const summaryKey = (id: string, zone: string) =>
  `/api/v1/pets/${id}/summary?timeZone=${encodeURIComponent(zone)}`;

export function DailySummary({ id }: { id: string }) {
  const tr = useTranslate();

  const { preferences, date } = useDates();
  const { data, error } = useSWR<{
    day: string;
    summary: string;
    health: string;
    activityHighlight: string | null;
    healthHighlight: string | null;
    nutrition: string;
  }>(
    summaryKey(id, preferences.timeZone),
    async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw Error();
      return r.json();
    },
    { refreshInterval: 60000, shouldRetryOnError: false },
  );
  if (!data) {
    return (
      <section className="profile-panel">
        <p role="status">
          {error
            ? tr(
                "Summaries unavailable. Your records are still available below.",
              )
            : tr("Preparing today’s summaries…")}
        </p>
      </section>
    );
  }
  return (
    <div className="pet-summaries">
      <section className="profile-panel daily-summary">
        <h2>
          <PawPrint size={18} /> {tr("Daily summary")}
          <small>{date(data.day)}</small>
        </h2>
        <p>{data.summary}</p>
        <Highlight text={data.activityHighlight} />
      </section>
      <section className="profile-panel daily-summary">
        <h2>
          <HeartPulse size={18} /> {tr("Health summary")}
          <small>{date(data.day)}</small>
        </h2>
        <p>{data.health}</p>
        <Highlight text={data.healthHighlight} />
        <p>
          <strong>{tr("Nutrition")}</strong> · {data.nutrition}
        </p>
      </section>
    </div>
  );
}
