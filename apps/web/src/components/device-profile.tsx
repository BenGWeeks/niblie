"use client";
import { compactMoments } from "@/lib/routine-moments";
import { useTranslate } from "@/components/language";

import { useDates } from "./date-preferences";
import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import useSWR, { useSWRConfig } from "swr";
import { ArrowLeft, Pencil, Clock3, Utensils, History } from "lucide-react";
import { FeedWarning } from "./feeding-warnings";
import {
  feederControlNote,
  supportsLocalFeeding,
  type FeedReport,
  type ScheduleSnapshot,
} from "@/lib/manual-feed";
import { ManualFeed } from "./manual-feed";
import { DeviceFood } from "./device-food";
import { DeviceActivity } from "./device-activity";
import { DeviceMoments } from "./device-moments";
import { LiveCamera } from "./live-camera";
import {
  CameraBattery,
  CameraRoom,
  DeviceLocation,
  SightingOption,
} from "./device-connection-fields";
import { FountainReading } from "./fountain-reading";
import { Button } from "./ui/button";
import type { Device, Recording, Household, Pet } from "@/lib/types";
async function read<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "Could not load device.");
  return data;
}
type Details = ScheduleSnapshot & {
  scheduleSource: string | null;
  latestFeed: FeedReport | null;
  ip?: string;
  firmware: string | null;
  hardwareVersion: string | null;
  online: boolean | null;
};
export function DeviceProfile({ id }: { id: string }) {
  const tr = useTranslate();

  const { dateTime } = useDates();
  const { mutate: refresh } = useSWRConfig();
  const { data, error, mutate } = useSWR<{
    device: Device;
    canManage: boolean;
    details: Details;
  }>(`/api/v1/devices/${id}`, read, {
    refreshInterval: (data) =>
      data?.device.recordSightings ||
      (data && supportsLocalFeeding(data.device))
        ? 30000
        : 0,
  });
  const { data: home } = useSWR<Household>("/api/v1/household", read);
  const { data: animals } = useSWR<{ pets: Pet[] }>("/api/v1/pets", read);
  const {
    data: clips,
    error: clipsError,
    mutate: reloadClips,
  } = useSWR<{ recordings: Recording[] }>(
    `/api/v1/recordings?deviceId=${id}&includeDay=1`,
    read,
    { refreshInterval: 15000 },
  );
  const editDialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false),
    [saving, setSaving] = useState(false),
    [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return <p>{tr("Opening your device…")}</p>;
  const { device, details } = data;
  const isFeeder = device.kind.includes("feeder");
  const controlNote = feederControlNote(device);
  const canWatch = !!(device.streamKey || device.homeAssistantEntityId);
  const hasCamera = canWatch || device.kind.includes("camera");
  const allClips = (clips?.recordings ?? []).filter(
    (clip) => clip.deviceId === device.id,
  );
  const summary = compactMoments(allClips);
  const recordings = expanded ? allClips : summary;
  const schedule = isFeeder && (
    <section className="device-schedule" aria-label={tr("Feeding schedule")}>
      <div className="schedule-heading">
        <span className="schedule-icon">
          <Clock3 size={19} />
        </span>
        <h3>{tr("Feeding schedule")}</h3>
        <span className="schedule-readonly">{tr("Read only")}</span>
      </div>
      {details.feedingPlans?.length ? (
        <>
          {details.feedingPlans.map((plan, index) => (
            <div key={index} className="schedule-plan">
              <div className="schedule-values">
                <div>
                  <span className="schedule-caption">
                    {plan.label} ·{" "}
                    {new Set(plan.days).size === 7
                      ? tr("Every day")
                      : plan.days.join(", ")}
                  </span>
                  <strong className="schedule-time">{plan.time}</strong>
                </div>
                <div>
                  <span className="schedule-caption">
                    <Utensils size={13} /> {tr("Amount")}
                  </span>
                  <strong className="schedule-quantity">
                    {plan.amount}
                    <small> {plan.unit}</small>
                  </strong>
                </div>
              </div>
            </div>
          ))}
          <p className="schedule-note">
            {tr("Saved schedule. Check the feeder for any later changes.")}
          </p>
        </>
      ) : details.nextFeedingTime ? (
        <>
          <div className="schedule-values">
            <div>
              <span className="schedule-caption">
                {tr("Last reported next feed")}
              </span>
              <strong className="schedule-time">
                {details.nextFeedingTime}
              </strong>
            </div>
            {details.nextFeedingQuantity != null && (
              <div>
                <span className="schedule-caption">
                  <Utensils size={13} /> {tr("Portion setting")}
                </span>
                <strong className="schedule-quantity">
                  {details.nextFeedingQuantity}
                  <small> {tr("portions")}</small>
                </strong>
              </div>
            )}
          </div>
          {details.portionUnit && (
            <p className="schedule-unit">
              {details.portionUnit === "1/12-cup portions"
                ? tr("1 portion = 1/12 cup")
                : details.portionUnit}
            </p>
          )}
          <p className="schedule-note">
            {tr(
              "Only the next planned feed was saved. Check the feeder for the full schedule.",
            )}
          </p>
        </>
      ) : (
        <p className="schedule-note">
          {tr(
            "No schedule is saved in Niblie. Check the feeder’s schedule before adding a portion.",
          )}
        </p>
      )}
      {(!!details.feedingPlans?.length || details.nextFeedingTime) &&
        details.capturedAt && (
          <p className="schedule-saved">
            <History size={14} />
            {tr("Saved")} {dateTime(details.capturedAt)}
          </p>
        )}
    </section>
  );
  const activity = (
    <DeviceActivity
      key={id}
      device={device}
      feedingPlans={details.feedingPlans}
      recordings={recordings}
      pets={animals?.pets ?? []}
      editable={["owner", "admin", "editor"].includes(home?.role ?? "")}
      onSaved={reloadClips}
    />
  );
  return (
    <div className="animal-profile device-profile">
      <Link href="/app/devices" className="section-link profile-back-link">
        <ArrowLeft size={18} /> {tr("Devices")}
      </Link>
      <header className="device-profile-heading">
        <div>
          <p className="tiny-label">{device.model ?? device.kind}</p>
          <h1>{device.name}</h1>
          <p>
            {device.location || (
              <CameraRoom
                entityId={data.canManage ? device.homeAssistantEntityId : null}
                fallback="Location not added"
              />
            )}
          </p>
        </div>
        {!hasCamera && (isFeeder || device.kind === "fountain") && (
          <Image
            className="device-profile-thumb"
            src={
              device.kind === "fountain"
                ? "/devices/petlibro-dockstream-2-black.png"
                : "/devices/petlibro-granary-white.png"
            }
            alt=""
            width={96}
            height={96}
          />
        )}
      </header>
      {details.latestFeed?.status === "failed" && (
        <FeedWarning
          name={device.name}
          time={details.latestFeed.time}
          capturedAt={details.latestFeed.capturedAt ?? details.capturedAt}
          output={details.latestFeed.output}
        />
      )}
      <div
        className={`device-overview-grid ${hasCamera ? "device-with-camera" : "device-without-camera"}`}
      >
        {(hasCamera || isFeeder || device.kind === "fountain") && (
          <div className="device-main-column">
            {data.canManage && supportsLocalFeeding(device) && (
              <div className="profile-panel">
                <ManualFeed key={id} id={id} name={device.name} />
              </div>
            )}
            <section className="profile-panel device-media-panel">
              {device.kind === "fountain" && (
                <FountainReading deviceId={id} householdId={home?.id} />
              )}
              {canWatch ? (
                <LiveCamera device={device} inline />
              ) : hasCamera ? (
                <p>
                  {tr(
                    "Live view is unavailable. No camera source is configured.",
                  )}
                </p>
              ) : null}
              {!canWatch && schedule}
            </section>
          </div>
        )}
        <aside
          className="profile-panel device-details-panel"
          aria-label={tr("Device details")}
        >
          <div className="profile-section-heading">
            <h2>{tr("Device details")}</h2>
            {data.canManage && !editing && (
              <Button
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setEditing(true);
                  editDialog.current?.showModal();
                }}
              >
                <Pencil size={15} /> {tr("Edit device")}
              </Button>
            )}
          </div>

          {!editing && message && <p role="status">{message}</p>}
          <dl className="device-facts">
            <div>
              <dt>{tr("Model")}</dt>
              <dd>{device.model ?? tr("Not specified")}</dd>
            </div>
            <div>
              <dt>{tr("Camera")}</dt>
              <dd>
                {canWatch
                  ? tr("Configured")
                  : hasCamera
                    ? tr("Not configured")
                    : tr("No camera")}
              </dd>
            </div>
            {details.firmware && (
              <div>
                <dt>{tr("Firmware")}</dt>
                <dd>{details.firmware}</dd>
              </div>
            )}
            {details.hardwareVersion && (
              <div>
                <dt>{tr("Hardware")}</dt>
                <dd>{details.hardwareVersion}</dd>
              </div>
            )}
            {details.ip && (
              <div>
                <dt>{tr("IP address · admins only")}</dt>
                <dd>{details.ip}</dd>
              </div>
            )}
            {(device.model !== "PLAF103" || details.online != null) && (
              <div>
                <dt>{tr("Saved status")}</dt>
                <dd>
                  {details.online == null
                    ? tr("Live status not connected")
                    : details.online
                      ? tr("Online at last check")
                      : tr("Offline at last check")}
                </dd>
              </div>
            )}
          </dl>
          {data.canManage && device.homeAssistantEntityId && (
            <CameraBattery entityId={device.homeAssistantEntityId} />
          )}
          {device.homeAssistantEntityId && (
            <p className="device-last-checked">
              {!device.recordSightings
                ? device.recordedPreview
                  ? tr("Last recording only")
                  : tr("Live view only")
                : (device.recordMotion
                    ? tr("Animal and motion clips")
                    : tr("Animal clips only")) +
                  (device.lastDetectionCheck
                    ? " " +
                      tr("· Last checked") +
                      " " +
                      dateTime(device.lastDetectionCheck)
                    : " " + tr("· Waiting for the first check"))}
            </p>
          )}
          {details.capturedAt && (
            <p className="device-last-checked">
              {tr("Saved device details ·")} {dateTime(details.capturedAt)}.
            </p>
          )}
          {controlNote && <p className="device-last-checked">{controlNote}</p>}
          {canWatch && schedule}
          {isFeeder && (
            <DeviceFood
              id={id}
              deviceName={device.name}
              editable={["owner", "admin", "editor"].includes(home?.role ?? "")}
            />
          )}
        </aside>
        {(hasCamera ||
          recordings.length > 0 ||
          !!details.feedingPlans?.length) &&
          activity}
      </div>
      {clipsError && (
        <p role="alert">
          {tr("Could not refresh saved moments.")}{" "}
          <button className="section-link" onClick={() => void reloadClips()}>
            {tr("Try again")}
          </button>
        </p>
      )}
      {summary.length < allClips.length && (
        <button
          className="secondary-button"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? tr("Group routine clips") : tr("Show all clips")}
        </button>
      )}
      {recordings.length > 0 && (
        <DeviceMoments
          device={device}
          recordings={recordings}
          pets={animals?.pets ?? []}
          editable={["owner", "admin", "editor"].includes(home?.role ?? "")}
          onSaved={() =>
            Promise.all([
              reloadClips(),
              refresh(
                (key) =>
                  typeof key === "string" &&
                  key.startsWith("/api/v1/day?") &&
                  new URLSearchParams(key.slice(key.indexOf("?") + 1)).get(
                    "deviceId",
                  ) === id,
              ),
            ])
          }
        />
      )}
      <dialog
        ref={editDialog}
        className="move-photo-dialog device-edit-dialog"
        aria-label={tr("Edit device")}
        onClose={() => setEditing(false)}
      >
        <h2>{tr("Edit device")}</h2>
        <form
          key={editing ? "open" : "closed"}
          className="device-settings-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            setSaving(true);
            setMessage("");
            try {
              const r = await fetch(`/api/v1/devices/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name: fields.get("name"),
                  location: fields.get("location"),
                  ...(device.homeAssistantEntityId
                    ? {
                        recordSightings: fields.has("recordSightings"),
                        recordMotion: fields.has("recordMotion"),
                        ...(animals && {
                          routineRule: fields.has("regular")
                            ? {
                                petIds: fields.getAll("regular"),
                                minutes: Number(fields.get("interval")),
                              }
                            : null,
                        }),
                      }
                    : {}),
                }),
              });
              if (!r.ok)
                throw new Error(
                  (await r.json()).error ?? tr("Could not save device."),
                );
              await mutate();
              editDialog.current?.close();
              setEditing(false);
              setMessage(tr("Device details saved."));
            } catch (e) {
              setMessage(
                e instanceof Error ? e.message : tr("Could not save device."),
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <label>
            {tr("Name")}
            <input
              name="name"
              defaultValue={device.name}
              maxLength={80}
              required
            />
          </label>
          {editing && (
            <DeviceLocation
              entityId={device.homeAssistantEntityId}
              location={device.location}
            />
          )}
          {device.homeAssistantEntityId && (
            <SightingOption
              enabled={device.recordSightings}
              motion={device.recordMotion}
              animals={animals?.pets}
              rule={device.routineRule}
            />
          )}
          {message && (
            <p role="alert" className="device-save-error">
              {message}
            </p>
          )}
          <div className="device-edit-actions">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => editDialog.current?.close()}
            >
              {tr("Cancel")}
            </Button>
            <Button disabled={saving}>
              {saving ? tr("Saving…") : tr("Save device")}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
