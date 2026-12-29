"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { BatteryFull, BatteryLow, BatteryMedium } from "lucide-react";
import { useDates } from "./date-preferences";
type Camera = {
  entityId: string;
  name: string;
  location: string;
  state: string;
  battery?:
    | { percent: number; reportedAt: string }
    | { percent: null; reportedAt: null };
};
function useCameraDirectory(active: boolean, entityId?: string | null) {
  const tr = useTranslate();

  const { data, error, isLoading } = useSWR(
    active ? "/api/v1/integrations/home-assistant/cameras" : null,
    async (u) => {
      const r = await fetch(u);
      const d = await r.json();
      if (!r.ok) throw Error(d.error ?? tr("Could not load cameras."));
      return d as { cameras: Camera[]; areas: string[] };
    },
    {
      shouldRetryOnError: false,
      refreshInterval: (current) =>
        entityId &&
        current?.cameras.some((c) => c.entityId === entityId && c.battery)
          ? 60_000
          : 0,
    },
  );
  const camera = data?.cameras.find((c) => c.entityId === entityId);
  return { data, camera, error, isLoading };
}

export function CameraRoom({
  entityId,
  fallback,
}: {
  entityId?: string | null;
  fallback: string;
}) {
  const { camera } = useCameraDirectory(!!entityId, entityId);
  return camera?.location || fallback;
}

export function CameraBattery({ entityId }: { entityId?: string | null }) {
  const tr = useTranslate();

  const { camera, error } = useCameraDirectory(!!entityId, entityId);
  const { dateTime } = useDates();
  if (!camera?.battery || error) return null;
  const { percent, reportedAt } = camera.battery;
  if (percent === null)
    return <p className="camera-battery">{tr("Battery level unavailable")}</p>;
  const Icon =
    percent <= 20 ? BatteryLow : percent < 75 ? BatteryMedium : BatteryFull;
  return (
    <p className="camera-battery">
      <span>
        <Icon size={17} aria-hidden="true" /> {tr("Battery")} {percent}%
      </span>
      <time dateTime={reportedAt}>
        {tr("Reported")} {dateTime(reportedAt)}
      </time>
    </p>
  );
}

export function DeviceLocation({
  entityId,
  location,
  maxLength = 120,
}: {
  entityId?: string | null;
  location?: string | null;
  maxLength?: number;
}) {
  const tr = useTranslate();

  const { data, camera } = useCameraDirectory(!!entityId, entityId);
  const assigned = camera?.location;
  const [value, setValue] = useState<string>();
  const room = value ?? (location?.trim() || assigned || "");
  const options = [
    ...new Set([...(data?.areas ?? []), assigned, location].filter(Boolean)),
  ];
  return (
    <label>
      {tr("Location")}
      {data?.areas?.length ? (
        <select
          name="location"
          value={room}
          onChange={(e) => setValue(e.target.value)}
        >
          {!assigned && <option value="">{tr("No room")}</option>}
          {options.map((area) => (
            <option value={area!} key={area}>
              {area}
              {area === assigned ? " · Home Assistant" : ""}
            </option>
          ))}
        </select>
      ) : (
        <input
          name="location"
          value={room}
          onChange={(e) => setValue(e.target.value)}
          placeholder={tr("e.g. Kitchen or Barn")}
          maxLength={maxLength}
        />
      )}
    </label>
  );
}
export function DeviceConnectionFields({
  initialSource = "manual",
}: {
  initialSource?: "manual" | "home-assistant";
}) {
  const tr = useTranslate();

  const [source, setSource] = useState(initialSource),
    [selected, setSelected] = useState("");
  const { data, camera, error, isLoading } = useCameraDirectory(
    source === "home-assistant",
    selected,
  );
  return (
    <>
      <label>
        {tr("Connection")}
        <select
          value={source}
          onChange={(e) => {
            setSource(
              e.target.value === "home-assistant" ? "home-assistant" : "manual",
            );
            setSelected("");
          }}
        >
          <option value="manual">{tr("Local bridge / manual device")}</option>
          <option value="home-assistant">Home Assistant</option>
        </select>
      </label>
      {source === "home-assistant" ? (
        <>
          <input type="hidden" name="kind" value="camera" />
          {error ? (
            <div role="alert" className="inline-error">
              <div>
                {error.message}{" "}
                <Link href="/app/settings">
                  {tr("Set up Home Assistant in Settings")}
                </Link>
              </div>
            </div>
          ) : isLoading ? (
            <p role="status">{tr("Finding Home Assistant cameras…")}</p>
          ) : data && !data.cameras.length ? (
            <p>
              {tr(
                "No camera entities are available to this Home Assistant user.",
              )}
            </p>
          ) : null}
          <label>
            {tr("Home Assistant camera")}
            <select
              name="homeAssistantEntityId"
              required
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                const camera = data?.cameras.find(
                    (c) => c.entityId === e.target.value,
                  ),
                  form = e.currentTarget.form;
                if (!camera || !form) return;
                const name = form.elements.namedItem("name");
                if (name instanceof HTMLInputElement) name.value = camera.name;
              }}
            >
              <option value="">{tr("Choose a camera…")}</option>
              {data?.cameras.map((c) => (
                <option key={c.entityId} value={c.entityId}>
                  {c.name}
                  {c.location && c.location !== c.name
                    ? ` · ${c.location}`
                    : ""}
                  {["unavailable", "unknown"].includes(c.state)
                    ? " " + tr("· unavailable")
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {camera?.battery && <CameraBattery entityId={camera.entityId} />}
          <SightingOption />
        </>
      ) : (
        <label>
          {tr("Device type")}
          <select name="kind">
            <option value="camera-feeder">{tr("Camera feeder")}</option>
            <option value="fountain">{tr("Water fountain")}</option>
            <option value="feeder">{tr("Feeder without camera")}</option>
            <option value="camera">{tr("Camera")}</option>
          </select>
        </label>
      )}
      {source === "manual" ? (
        <>
          <DeviceLocation maxLength={100} />
          <label>
            {tr("Model")}
            <input
              name="model"
              maxLength={80}
              placeholder={tr("e.g. PLAF203")}
            />
          </label>
        </>
      ) : (
        <input type="hidden" name="location" value={camera?.location ?? ""} />
      )}
      {source === "manual" && (
        <>
          <label>
            {tr("Camera stream key")}
            <input
              name="streamKey"
              maxLength={80}
              pattern="[a-zA-Z0-9_-]+"
              placeholder={tr("Matches your local bridge configuration")}
            />
          </label>
          <p className="muted">
            {tr(
              "For devices without cameras, leave the stream key blank. Device credentials belong on your private bridge.",
            )}
          </p>
        </>
      )}
    </>
  );
}

export function SightingOption({
  enabled = false,
  motion = false,
  animals,
  rule,
}: {
  enabled?: boolean;
  motion?: boolean;
  animals?: { id: string; name: string }[];
  rule?: import("@/lib/routine-moments").RoutineRule | null;
}) {
  const tr = useTranslate();

  const [active, setActive] = useState(enabled);
  const [group, setGroup] = useState(!!rule);
  const [selected, setSelected] = useState(rule?.petIds ?? []);
  return (
    <>
      <label className="sighting-option">
        <input
          type="checkbox"
          name="recordSightings"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        <span>
          {tr("Save animal sightings")}
          <small>
            {tr(
              "Check camera images in the background. Save short, silent clips when an animal is spotted and match pets to their daily activity.",
            )}
          </small>
        </span>
      </label>
      {active && !!animals?.length && (
        <>
          <label className="sighting-option">
            <input
              type="checkbox"
              checked={group}
              onChange={(e) => setGroup(e.target.checked)}
            />
            <span>
              {tr("Group routine clips")}
              <small>
                {tr(
                  "Show one clip per interval and mute alerts for selected animals and unidentified activity. Other recognised animals stay visible.",
                )}
              </small>
            </span>
          </label>
          {group && (
            <fieldset>
              <legend>{tr("Regular animals")}</legend>
              {animals.map((p) => (
                <label className="sighting-option" key={p.id}>
                  <input
                    type="checkbox"
                    name="regular"
                    value={p.id}
                    checked={selected.includes(p.id)}
                    required={
                      !animals.some((a) => selected.includes(a.id)) &&
                      p === animals[0]
                    }
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, p.id]
                          : selected.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {p.name}
                </label>
              ))}
              <label>
                {tr("Interval")}
                <select name="interval" defaultValue={rule?.minutes ?? 30}>
                  {[15, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {tr("{0} min", m)}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                {tr(
                  "New clips matching only these animals expire after 48 hours unless kept or reviewed. Household limits still apply.",
                )}
              </small>
            </fieldset>
          )}
        </>
      )}
      {active && (
        <label className="sighting-option">
          <input type="checkbox" name="recordMotion" defaultChecked={motion} />
          <span>
            {tr("Include other motion")}
            <small>
              {tr(
                "Also save short, silent clips of movement without animals, including people and vehicles.",
              )}
            </small>
          </span>
        </label>
      )}
    </>
  );
}
