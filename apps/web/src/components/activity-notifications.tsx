"use client";

import { Camera, ChevronRight, PawPrint } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import useSWR from "swr";
import type { Device, Pet } from "@/lib/types";
import { useDates } from "./date-preferences";
import { Button } from "./ui/button";
import styles from "./activity-notifications.module.css";

const activityPath = "/api/v1/notifications/activity";
const recentPath = "/api/v1/notifications/recent";
import {
  cameraKinds,
  selectedKinds,
  cameraLabels,
  sameKinds,
  type ActivityChoices,
  type CameraKind,
} from "@/lib/camera-events";
type Follows = ActivityChoices;
type Activity = Follows & {
  pets: Pick<Pet, "id" | "name" | "photoFilename" | "species">[];
  devices: Pick<Device, "id" | "name" | "kind">[];
};
type Recent = {
  cameraEvents?: CameraKind[];
  id: string;
  deviceName: string;
  startedAt: string;
  petNames: string[];
  suggested: boolean;
};

async function activity(
  path: string,
  follows?: Follows,
): Promise<Activity | null> {
  const response = await fetch(
    path,
    follows
      ? {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(follows),
        }
      : undefined,
  );
  if (!follows && response.status === 404) return null;
  if (!response.ok) throw Error("Activity settings unavailable");
  const result = await response.json();
  if (
    !["pets", "devices", "petIds", "deviceIds"].every((key) =>
      Array.isArray(result?.[key]),
    )
  ) {
    if (!follows) return null;
    throw Error("Could not verify your changes");
  }
  return result;
}

function RecentActivity({ petIds, deviceIds, cameraTypes }: Follows) {
  const { dateTime } = useDates();
  const { data } = useSWR<Recent[]>(
    [recentPath, petIds, deviceIds, cameraTypes],
    async () => {
      const response = await fetch(recentPath);
      if (!response.ok) return [];
      const { events } = await response.json();
      return Array.isArray(events) ? events.slice(0, 20) : [];
    },
    { shouldRetryOnError: false },
  );
  if (!data?.length) return null;
  return (
    <details className={styles.recent}>
      <summary>Recent activity · Last 24 hours</summary>
      <ul>
        {data.map((event) => (
          <li key={event.id}>
            <Link
              href={`/moments/${encodeURIComponent(event.id)}`}
              prefetch={false}
            >
              <span>
                <strong>
                  {event.suggested ? "AI suggests " : ""}
                  {event.petNames.join(", ") ||
                    event.cameraEvents
                      ?.map((k) => cameraLabels[k])
                      .join(" · ") ||
                    "New moment"}
                </strong>
                <small>
                  {event.deviceName} ·{" "}
                  <time dateTime={event.startedAt}>
                    {dateTime(event.startedAt)}
                  </time>
                </small>
              </span>
              <ChevronRight size={18} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ActivityNotifications() {
  const { data, error, mutate } = useSWR(
    activityPath,
    (url: string) => activity(url),
    { shouldRetryOnError: false },
  );
  // Keep changes to individual checkboxes while SWR refreshes the household.
  const [edits, setEdits] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  function edit(next: typeof edits) {
    setEdits(next);
    setFailure("");
    setMessage("");
  }
  if (data === null)
    return <p>Activity alerts are unavailable on this server.</p>;
  if (!data)
    return error ? (
      <p role="alert">
        Couldn’t load activity preferences.{" "}
        <Button variant="outline" onClick={() => void mutate()}>
          Try again
        </Button>
      </p>
    ) : (
      <p role="status">Loading activity preferences…</p>
    );

  const groups = [
    {
      title: "Pets",
      key: "petIds",
      items: data.pets,
      empty: "No pets in this household yet.",
    },
    {
      title: "Cameras",
      key: "deviceIds",
      items: data.devices,
      empty: "No enabled cameras in this household.",
    },
  ] as const;
  const follows: Follows = { petIds: [], deviceIds: [] };
  if (data.cameraTypes) follows.cameraTypes = {};
  let dirty = false;
  for (const { key, items } of groups) {
    for (const { id } of items) {
      const saved = data[key].includes(id);
      const checked = edits[key + id] ?? saved;
      if (checked && key === "deviceIds" && follows.cameraTypes) {
        const types = cameraKinds.filter(
          (k) =>
            edits[id + ":" + k] ?? data.cameraTypes?.[id]?.includes(k) ?? true,
        );
        if (types.length) {
          follows.cameraTypes[id] = types;
          follows.deviceIds.push(id);
        }
        if (
          saved &&
          (types.length !== selectedKinds(data, id).length ||
            types.some((k) => !selectedKinds(data, id).includes(k)))
        )
          dirty = true;
      } else if (checked) follows[key].push(id);
      if (checked !== saved) dirty = true;
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    setFailure("");
    try {
      const updated = await activity(activityPath, follows);
      if (
        !updated ||
        !sameKinds(follows, updated) ||
        groups.some(
          ({ key }) =>
            updated[key].length !== follows[key].length ||
            follows[key].some((id) => !updated[key].includes(id)),
        )
      )
        throw Error("Selections changed");
      await mutate(updated, false);
      setEdits({});
      setMessage(
        updated.deviceIds.length || updated.petIds.length
          ? "Follows saved."
          : "Activity alerts are off.",
      );
    } catch {
      setFailure(
        "Couldn’t save your follows. Check your choices and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`profile-panel ${styles.panel}`}
      aria-labelledby="follow-activity"
    >
      <h2 id="follow-activity">Follow activity</h2>
      <p>
        Follow a pet for confirmed sightings and AI suggestions, or choose
        activity types for each camera. Muting alerts keeps recording on. Each
        moment sends at most one alert.
      </p>
      <form onSubmit={save}>
        <div className={styles.groups}>
          {groups.map(({ key, title, items, empty }) => (
            <fieldset key={key} disabled={busy}>
              <legend>{title}</legend>
              {!items.length && <p>{empty}</p>}
              {items.map((item) => (
                <div key={item.id}>
                  <label>
                    <span className={styles.picture} aria-hidden>
                      {"photoFilename" in item && item.photoFilename ? (
                        <Image
                          alt=""
                          width={34}
                          height={34}
                          unoptimized
                          src={`/api/v1/pets/${encodeURIComponent(item.id)}/photo`}
                        />
                      ) : key === "petIds" ? (
                        <PawPrint size={18} />
                      ) : (
                        <Camera size={18} />
                      )}
                    </span>
                    <span>{item.name}</span>
                    <input
                      type="checkbox"
                      aria-label={`Follow ${item.name}`}
                      checked={follows[key].includes(item.id)}
                      onChange={(e) => {
                        const next = { ...edits };
                        if (key === "deviceIds")
                          for (const k of cameraKinds)
                            delete next[item.id + ":" + k];
                        if (data[key].includes(item.id) === e.target.checked)
                          delete next[key + item.id];
                        else next[key + item.id] = e.target.checked;
                        edit(next);
                      }}
                    />
                  </label>
                  {key === "deviceIds" &&
                    follows.cameraTypes &&
                    follows.deviceIds.includes(item.id) && (
                      <div className={styles.types}>
                        {cameraKinds.map((k) => (
                          <label key={k}>
                            <input
                              type="checkbox"
                              aria-label={item.name + " · " + cameraLabels[k]}
                              checked={selectedKinds(follows, item.id).includes(
                                k,
                              )}
                              onChange={(e) => {
                                const next = {
                                  ...edits,
                                  [item.id + ":" + k]: e.target.checked,
                                };
                                if (
                                  !e.target.checked &&
                                  selectedKinds(follows, item.id).length === 1
                                ) {
                                  for (const kind of cameraKinds)
                                    delete next[item.id + ":" + kind];
                                  next[key + item.id] = false;
                                }
                                edit(next);
                              }}
                            />
                            {cameraLabels[k]}
                          </label>
                        ))}
                      </div>
                    )}
                </div>
              ))}
            </fieldset>
          ))}
        </div>
        {(data.pets.length > 0 || data.devices.length > 0) && (
          <div className={styles.actions}>
            {failure ? (
              <span role="alert" className="inline-error">
                {failure}
              </span>
            ) : (
              <span role="status">{dirty ? "Unsaved follows" : message}</span>
            )}
            {dirty && (
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                onClick={() => edit({})}
              >
                Discard
              </Button>
            )}
            <Button type="submit" disabled={busy || !dirty}>
              {busy ? "Saving…" : "Save follows"}
            </Button>
          </div>
        )}
      </form>
      {(data.petIds.length > 0 || data.deviceIds.length > 0) && (
        <RecentActivity
          petIds={data.petIds}
          deviceIds={data.deviceIds}
          cameraTypes={data.cameraTypes}
        />
      )}
    </section>
  );
}
