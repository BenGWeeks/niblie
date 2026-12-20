"use client";
import { useTranslate } from "@/components/language";

import { useDates } from "./date-preferences";
import { useState } from "react";
import useSWR from "swr";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
} from "chart.js";
import { Line } from "react-chartjs-2";
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
);
type Point = { date: string; clips: number; seconds: number };
export function ActivityChart({
  demo = false,
  householdId,
}: {
  demo?: boolean;
  householdId?: string;
}) {
  const tr = useTranslate();

  const { date } = useDates();
  const [days, setDays] = useState(7);
  const [sampleToday] = useState(() => Date.now());
  const [metric, setMetric] = useState<"clips" | "minutes">("clips");
  const { data, error, isLoading } = useSWR<{ points: Point[] }>(
    demo || !householdId
      ? null
      : [`/api/v1/activity?days=${days}`, householdId],
    async ([url]: [string, string]) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(tr("Could not load activity."));
      return r.json();
    },
  );
  const points = demo
    ? Array.from({ length: days }, (_, i) => {
        const clips = [3, 7, 4, 9, 6, 11, 8][i % 7]!;
        return {
          date: new Date(sampleToday - (days - i - 1) * 86400000)
            .toISOString()
            .slice(0, 10),
          clips,
          seconds: clips * 36,
        };
      })
    : (data?.points ?? []);
  const values = points.map((p) =>
    metric === "clips" ? p.clips : Math.round(p.seconds / 6) / 10,
  );
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <section className="activity-panel" aria-labelledby="activity-heading">
      <div className="section-title">
        <div>
          <span className="tiny-label">{tr("THE RHYTHM OF THEIR DAY")}</span>
          <h2 id="activity-heading">{tr("Little moments, over time")}</h2>
          <p>
            {demo
              ? tr("Illustrative sample activity")
              : tr("Your household’s saved camera recordings")}{" "}
            {tr("· UTC days")}
          </p>
        </div>
        <label>
          {tr("Show")}{" "}
          <select
            aria-label={tr("Activity period")}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 14, 30].map((d) => (
              <option key={d} value={d}>
                {d} {tr("days")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="chart-summary">
        <strong>{Math.round(total * 10) / 10}</strong>
        <span>
          {metric === "clips" ? tr("recorded moments") : tr("minutes recorded")}
        </span>
        <div className="chart-metrics">
          {(["clips", "minutes"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={metric === m}
              onClick={() => setMetric(m)}
            >
              {m === "clips" ? tr("Moments") : tr("Recorded minutes")}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert">{tr("Activity is unavailable. Please try again.")}</p>
      ) : isLoading && !demo ? (
        <p role="status">{tr("Loading your activity…")}</p>
      ) : (
        <>
          <div className="activity-canvas">
            <Line
              aria-label={tr(
                "{0}-day {1} chart{2}",
                days,
                metric === "clips" ? "recording count" : "recorded minutes",
                demo ? ", sample data" : "",
              )}
              role="img"
              data={{
                labels: points.map((p) =>
                  date(p.date, { month: "short", day: "numeric" }),
                ),
                datasets: [
                  {
                    label:
                      metric === "clips"
                        ? tr("Recorded moments")
                        : tr("Recorded minutes"),
                    data: values,
                    borderColor: "#47765c",
                    backgroundColor: "#89b2902b",
                    fill: true,
                    tension: 0.35,
                    cubicInterpolationMode: "monotone",
                    pointRadius: 3,
                    pointHoverRadius: 6,
                    borderWidth: 3,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    backgroundColor: "#234b3b",
                    padding: 12,
                    cornerRadius: 12,
                  },
                },
                scales: {
                  x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: { maxTicksLimit: 7, color: "#7b8977" },
                  },
                  y: {
                    beginAtZero: true,
                    border: { display: false },
                    grid: { color: "#dfe7d944" },
                    ticks: {
                      precision: metric === "clips" ? 0 : 1,
                      color: "#7b8977",
                    },
                  },
                },
              }}
            />
          </div>
          {!total && (
            <p className="chart-note">
              {tr("Your first saved recording will start the story here.")}
            </p>
          )}
          <details className="chart-data">
            <summary>{tr("View the numbers")}</summary>
            <table>
              <thead>
                <tr>
                  <th>{tr("Date (UTC)")}</th>
                  <th>{tr("Moments")}</th>
                  <th>{tr("Recorded minutes")}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.date}>
                    <td>{p.date}</td>
                    <td>{p.clips}</td>
                    <td>{(p.seconds / 60).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
      <p className="chart-note">
        {demo ? tr("Sample data.") + " " : ""}
        {tr(
          "Recording counts and duration describe saved video, not feeding visits or food eaten.",
        )}
      </p>
    </section>
  );
}
