"use client";
import { useState } from "react";
import Image from "next/image";
import { Sparkles, Play } from "lucide-react";
import {
  momentAnimalIds,
  type Recording,
  type Device,
  type Pet,
} from "@/lib/types";
import { cameraSubjects } from "@/lib/camera-events";
import { hasSuggestedIdentity, eventKind } from "@/lib/moment-activity";
import { calendarDay } from "@/lib/calendar-day";
import { useDates } from "./date-preferences";
import { MomentDialog } from "./moment-animals";
export function MomentGrid({
  recordings,
  pets,
  editable,
  onSaved,
  mode = "days",
  devices = [],
  demo = false,
  singleDay = false,
}: {
  devices?: Device[];
  demo?: boolean;
  singleDay?: boolean;
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
  mode?: "days" | "timeline" | "day-cards";
}) {
  const { preferences, date } = useDates(),
    [open, setOpen] = useState<Recording | null>(null),
    groups = new Map<string, Recording[]>();
  const clock = new Intl.DateTimeFormat(
    preferences.dateFormat === "us" ? "en-US" : "en-GB",
    {
      timeZone: preferences.timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: preferences.clock === "12",
    },
  );
  for (const r of [...recordings].sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
  )) {
    const day = calendarDay(r.startedAt, preferences.timeZone);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(r);
  }
  return (
    <div className={`shared-moment-grid shared-layout-${mode}`}>
      {[...groups].map(([day, items]) => (
        <section key={day} className="pet-moment-day">
          <details
            open
            className={
              mode === "day-cards"
                ? "moment-day-collapsible"
                : "moment-day-static"
            }
          >
            <summary hidden={singleDay}>
              {date(day)} <span>{items.length}</span>
            </summary>
            <div className="pet-moment-grid">
              {items.map((r, index) => {
                const animals = pets.filter((p) =>
                    momentAnimalIds(r).includes(p.id),
                  ),
                  ai = hasSuggestedIdentity(r);
                const started = clock.format(new Date(r.startedAt));
                const camera = devices.find((d) => d.id === r.deviceId)?.name;
                const source =
                  camera ??
                  (eventKind(r) === "feed"
                    ? "Feed window"
                    : eventKind(r) === "animal"
                      ? "Animal camera"
                      : "Movement");
                const detected = cameraSubjects(r);
                const identity = animals.length
                  ? (ai ? "AI suggests " : "Confirmed ") +
                    animals.map((p) => p.name).join(", ")
                  : r.animalReview === "none"
                    ? "No animals"
                    : eventKind(r) === "animal"
                      ? "Unidentified"
                      : detected || "Movement";

                return (
                  <article key={r.id} className="pet-moment-tile">
                    <button
                      className="pet-moment-image"
                      disabled={demo}
                      onClick={() => setOpen(r)}
                      aria-label={`Open moment at ${started} on ${date(day)}, ${source}, ${r.durationSeconds} seconds, ${identity}, ${index + 1} of ${items.length}`}
                    >
                      {demo ? (
                        <span className="demo-moment-thumb">🐈</span>
                      ) : (
                        <Image
                          src={`/api/v1/recordings/${r.id}/thumbnail`}
                          alt="Saved moment"
                          width={480}
                          height={270}
                          unoptimized
                        />
                      )}
                      <span className="pet-moment-duration">
                        {r.durationSeconds}s
                      </span>
                      <span className="pet-moment-play">
                        <Play size={17} />
                      </span>
                    </button>
                    <div className="moment-caption">
                      <div>
                        <time dateTime={r.startedAt}>{started}</time>
                        {ai ? (
                          <span className="moment-ai">
                            <Sparkles size={13} />
                            AI guess
                          </span>
                        ) : animals.length ? (
                          <span>Confirmed</span>
                        ) : r.animalReview === "none" ? (
                          "No pets"
                        ) : eventKind(r) === "animal" ? (
                          "Unidentified"
                        ) : eventKind(r) === "feed" ? (
                          "Feed window"
                        ) : (
                          detected || "Movement"
                        )}
                      </div>
                      {detected &&
                        (animals.length > 0 ||
                          eventKind(r) === "animal" ||
                          r.animalReview === "none") && (
                          <small>{detected}</small>
                        )}
                      {camera && <small>{camera}</small>}
                      {!!animals.length && (
                        <div className="moment-names">
                          {animals.map((p) => (
                            <span key={p.id}>
                              {p.photoFilename && !demo ? (
                                <Image
                                  src={`/api/v1/pets/${p.id}/photo`}
                                  alt=""
                                  width={26}
                                  height={26}
                                  unoptimized
                                />
                              ) : (
                                <span aria-hidden="true">
                                  {p.species.toLowerCase() === "goat"
                                    ? "🐐"
                                    : "🐈"}
                                </span>
                              )}
                              {p.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </details>
        </section>
      ))}
      {open && (
        <MomentDialog
          recording={open}
          pets={pets}
          editable={editable}
          onSaved={onSaved}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
