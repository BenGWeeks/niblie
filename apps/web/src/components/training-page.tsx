"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import { suggestionsPath } from "@/lib/training-queue";
import useSWR, { useSWRConfig } from "swr";
import { useDates } from "./date-preferences";
import { AITraining } from "./ai-training";
import { type Household, type Pet, type Recording } from "@/lib/types";
async function read<T>(u: string): Promise<T> {
  const r = await fetch(u);
  if (!r.ok) throw Error("Could not load training reviews.");
  return r.json();
}
export function TrainingPage({ day }: { day?: string }) {
  const tr = useTranslate();

  const [before, setBefore] = useState("");
  const { preferences, date } = useDates();
  const { mutate: refresh } = useSWRConfig();
  const queueKey = day
    ? `/api/v1/day?date=${day}&timeZone=${encodeURIComponent(preferences.timeZone)}`
    : suggestionsPath + before;
  const {
      data: clips,
      error,
      mutate,
    } = useSWR<{
      recordings: Recording[];
      waiting?: number;
      devices?: { id: string; name: string }[];
    }>(queueKey, read),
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
          <h1>{tr("AI Training")}</h1>
          <p>
            {tr(
              "Identify the animal in the photo. You can watch the clip for context.",
            )}
            {day ? ` · ${date(day)}` : ""}
          </p>
        </div>
      </header>
      {error || animalsError || homeError ? (
        <p role="alert">
          {tr("Could not load training reviews. Refresh to retry.")}
        </p>
      ) : !clips || !animals || !home ? (
        <p role="status">{tr("Loading guesses…")}</p>
      ) : (
        <section className="profile-panel">
          <AITraining
            key={day ?? "all" + before}
            waiting={clips.waiting}
            devices={clips.devices}
            before={day ? "" : before}
            setBefore={setBefore}
            recordings={clips.recordings}
            pets={animals.pets}
            editable={
              !!home?.role
                .split(",")
                .some((r) => ["owner", "admin", "editor"].includes(r))
            }
            onSaved={async () => {
              // Invalidate cached days even when Home is currently unmounted.
              void refresh(
                (key) =>
                  typeof key === "string" &&
                  key !== queueKey &&
                  key !== "/api/v1/pets" &&
                  /^\/api\/v1\/(?:day|recordings|pets)(?:[/?]|$)/.test(key),
                undefined,
                { revalidate: true },
              );
              // Keep pet data mounted while revalidating it so a save cannot
              // reset the review card, its keyboard focus or the skipped list.
              void refresh("/api/v1/pets");
              await mutate();
            }}
          />
        </section>
      )}
    </section>
  );
}
