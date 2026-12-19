"use client";
import useSWR from "swr";
import { useDates } from "./date-preferences";
import { AITraining } from "./ai-training";
import { type Household, type Pet, type Recording } from "@/lib/types";
async function read<T>(u: string): Promise<T> {
  const r = await fetch(u);
  if (!r.ok) throw Error("Could not load training reviews.");
  return r.json();
}
export function TrainingPage({ day }: { day?: string }) {
  const { preferences, date } = useDates();
  const {
      data: clips,
      error,
      mutate,
    } = useSWR<{ recordings: Recording[] }>(
      day
        ? `/api/v1/day?date=${day}&timeZone=${encodeURIComponent(preferences.timeZone)}`
        : "/api/v1/recordings?suggestions=1",
      read,
    ),
    { data: animals, error: animalsError } = useSWR<{ pets: Pet[] }>(
      "/api/v1/pets",
      read,
    ),
    { data: home, error: homeError } = useSWR<Household>(
      "/api/v1/household",
      read,
    );
  return (
    <section className="training-page">
      <header className="page-heading">
        <div>
          <h1>AI Training</h1>
          <p>
            Check who appears in each moment before confirming.
            {day ? ` · ${date(day)}` : ""}
          </p>
        </div>
      </header>
      {error || animalsError || homeError ? (
        <p role="alert">Could not load training reviews. Refresh to retry.</p>
      ) : !clips || !animals || !home ? (
        <p role="status">Loading guesses…</p>
      ) : (
        <section className="profile-panel">
          <AITraining
            key={day ?? "all"}
            recordings={clips.recordings}
            pets={animals.pets}
            editable={
              !!home?.role
                .split(",")
                .some((r) => ["owner", "admin", "editor"].includes(r))
            }
            onSaved={async () => {
              await mutate();
            }}
          />
        </section>
      )}
    </section>
  );
}
