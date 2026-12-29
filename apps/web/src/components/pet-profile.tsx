"use client";
import { IntakeChart } from "./intake-chart";
import { speciesLabel } from "@/lib/language";
import { useTranslate } from "@/components/language";

import { useDates } from "./date-preferences";
import { calendarDay, weightTimestamp } from "@/lib/calendar-day";
import { useMinuteClock } from "./use-minute-clock";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import useSWR, { useSWRConfig } from "swr";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";
import { TodayDashboard } from "./today-dashboard";
import { DailySummary, summaryKey } from "./daily-summary";
import { Line } from "react-chartjs-2";
import { PetMoments } from "./pet-moments";
import { targetWeightPlugin } from "./weight-target";
import { AnimalNotes } from "./animal-notes";
import { PetPortrait } from "./pet-portrait";
import { Button } from "./ui/button";
import {
  Check,
  CheckCircle2,
  Trash2,
  ImagePlus,
  ArrowRightLeft,
  Pencil,
  Plus,
  ArrowLeft,
} from "lucide-react";
import type { Pet, Recording } from "@/lib/types";
import { petProfileMoments } from "@/lib/moment-activity";
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
);
async function read<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "Could not load profile.");
  return d;
}
async function save(url: string, data: unknown, method = "POST") {
  const r = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error((await r.json()).error ?? "Could not save.");
}
type Weight = { id: string; grams: number; measuredAt: string };
export function PetProfile({ id }: { id: string }) {
  const tr = useTranslate();

  const { date, preferences } = useDates();
  const { mutate: refresh } = useSWRConfig();
  const refreshSummary = () => {
    void refresh(summaryKey(id, preferences.timeZone));
  };
  const base = `/api/v1/pets/${id}`;
  const {
    data: profile,
    error,
    mutate,
  } = useSWR<{ pet: Pet; canEdit: boolean }>(base, read);
  const {
    data: weights,
    error: weightsError,
    mutate: reloadWeights,
  } = useSWR<{
    weights: Weight[];
  }>(base + "/weights", read);
  const {
    data: references,
    error: galleryError,
    mutate: reloadPhotos,
  } = useSWR<{
    photos: {
      id: string;
      createdAt: string;
      width: number | null;
      height: number | null;
      approved: boolean;
      hasOriginal: boolean;
    }[];
  }>(base + "/references", read, { refreshInterval: 5000 });
  const {
    data: clips,
    error: clipsError,
    mutate: reloadClips,
  } = useSWR<{
    recordings: Recording[];
  }>(`/api/v1/recordings?petId=${id}&includeSuggested=1`, read, {
    refreshInterval: 15000,
  });
  const { data: animals } = useSWR<{ pets: Pet[] }>("/api/v1/pets", read);
  const [mediaTab, setMediaTab] = useState<"gallery" | "moments">("moments");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [limit, setLimit] = useState(24);
  const photoDialog = useRef<HTMLDialogElement>(null);
  const photo = references?.photos.find((item) => item.id === photoId);
  useEffect(() => {
    if (photo && !photoDialog.current?.open) photoDialog.current?.showModal();
    if (!photo && photoDialog.current?.open) photoDialog.current.close();
  }, [photo]);
  function jumpTo(tab: "gallery" | "moments") {
    setMediaTab(tab);
    const target = document.getElementById(`animal-${tab}-tab`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const moveDialog = useRef<HTMLDialogElement>(null);
  const entryDialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<
    "details" | "weight" | "target" | null
  >(null);
  useEffect(() => {
    if (editing && !entryDialog.current?.open) entryDialog.current?.showModal();
  }, [editing]);
  const [moving, setMoving] = useState<string | null>(null);
  useEffect(() => {
    if (moving && !moveDialog.current?.open) moveDialog.current?.showModal();
  }, [moving]);
  const today = calendarDay(useMinuteClock(), preferences.timeZone);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : tr("Could not save."));
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <div className="animal-profile">
        <Link href="/app/pets" className="section-link profile-back-link">
          <ArrowLeft size={18} /> {tr("Pets")}
        </Link>
        <p role="alert">{error.message}</p>
      </div>
    );
  if (!profile)
    return (
      <div className="animal-profile">
        <p role="status">{tr("Opening their little world…")}</p>
      </div>
    );
  const { pet, canEdit } = profile;
  const history = weights?.weights ?? [];
  const moments = petProfileMoments(clips?.recordings ?? [], id);
  function savedMoment() {
    refreshSummary();
    return Promise.all([
      reloadClips(),
      refresh(
        (key) => typeof key === "string" && key.startsWith("/api/v1/day?"),
      ),
    ]);
  }
  return (
    <div className="animal-profile">
      <Link href="/app/pets" className="section-link profile-back-link">
        <ArrowLeft size={18} /> {tr("Pets")}
      </Link>
      <div className="pet-overview">
        <header className="profile-header">
          <PetPortrait
            key={pet.photoFilename ?? id}
            pet={pet}
            eager
            editable={canEdit}
          />
          <div className="pet-description">
            <p className="tiny-label">{speciesLabel(pet.species, tr)}</p>
            <div className="pet-title-row">
              <h1>{pet.name}</h1>
              {canEdit && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setMessage("");
                    setEditing("details");
                  }}
                >
                  <Pencil size={16} /> {tr("Edit pet")}
                </Button>
              )}
            </div>
            <div className="pet-media-links">
              <Button variant="outline" onClick={() => jumpTo("gallery")}>
                {tr("Gallery")}
              </Button>
              <Button variant="outline" onClick={() => jumpTo("moments")}>
                {tr("Moments")}
              </Button>
            </div>
            {pet.notes && <p>{pet.notes}</p>}
            {pet.identifyingFeatures && (
              <p style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
                <strong>{tr("Identifying features")}</strong>
                <br />
                {pet.identifyingFeatures}
              </p>
            )}
            <p className="profile-demographics">
              {pet.sex === "female"
                ? tr("Female")
                : pet.sex === "male"
                  ? tr("Male")
                  : tr("Gender not added")}{" "}
              ·{" "}
              {pet.dateOfBirth
                ? tr("Born {0}", date(pet.dateOfBirth))
                : tr("Date of birth not added")}
            </p>
          </div>
        </header>
        <section className="profile-panel pet-weight">
          <div className="profile-section-heading">
            <h2>{tr("Weight history")}</h2>
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setEditing("weight");
                }}
              >
                <Plus size={16} /> {tr("Record weight")}
              </Button>
            )}
          </div>
          <div className="profile-birthday">
            <span>
              {tr("Target weight:")}{" "}
              {pet.targetWeightGrams != null
                ? `${pet.targetWeightGrams / 1000} kg`
                : tr("Not set")}
            </span>
            {canEdit && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={tr("Edit target weight")}
                onClick={() => {
                  setMessage("");
                  setEditing("target");
                }}
              >
                <Pencil size={16} />
              </Button>
            )}
          </div>
          {weightsError && (
            <p role="alert">
              {tr("Couldn’t refresh weight history.")}{" "}
              <button
                className="section-link"
                onClick={() => void reloadWeights()}
              >
                {tr("Try again")}
              </button>
            </p>
          )}
          {!weights && !weightsError && (
            <p role="status">{tr("Loading weight history…")}</p>
          )}
          {weights && !history.length && !weightsError && (
            <p>{tr("No measured weights yet.")}</p>
          )}
          {history.length > 0 && (
            <div className="profile-chart">
              <Line
                aria-label={tr("{0}'s weight history", pet.name)}
                plugins={[targetWeightPlugin]}

                data={{
                  labels: history.map((w) => date(w.measuredAt)),
                  datasets: [
                    {
                      label: tr("Weight (kg)"),
                      data: history.map((w) => w.grams / 1000),
                      borderColor: "#477b61",
                      backgroundColor: "#477b61",
                      cubicInterpolationMode: "monotone",
                      borderCapStyle: "round",
                      pointRadius: 3.5,
                      pointHoverRadius: 5,
                      pointBorderColor: "#fff",
                      pointBorderWidth: 1.5,
                    },
                  ],
                }}
                options={{
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { display: false },
                    targetWeight: {
                      kilograms:
                        pet.targetWeightGrams != null
                          ? pet.targetWeightGrams / 1000
                          : null,
                    },
                  },
                  scales: {
                    y: {
                      title: { display: true, text: "kg" },
                      ...(pet.targetWeightGrams != null
                        ? {
                            suggestedMin: pet.targetWeightGrams / 1000 - 0.2,
                            suggestedMax: pet.targetWeightGrams / 1000 + 0.2,
                          }
                        : {}),
                    },
                  },
                }}
              />
            </div>
          )}
        </section>
      </div>
      {message && !editing && !photo && !moving && (
        <p role="status" aria-live="polite">
          {message}
        </p>
      )}
      <DailySummary id={id} />
      <section className="profile-panel" aria-labelledby="intake-heading">
        <h2 id="intake-heading">
          {tr("Estimated food intake")}{" "}
          <span className="intake-beta">{tr("Beta")}</span>
        </h2>
        <IntakeChart
          base={base}
          zone={preferences.timeZone}
          edit={canEdit}
          species={pet.species}
        />
        <p>{tr("Feeder visits alone cannot tell us how much your pet ate.")}</p>
      </section>
      <TodayDashboard
        pet={pet}
        onSaved={() => {
          refreshSummary();
          return reloadClips();
        }}
      />
      <AnimalNotes id={id} editable={canEdit} onSaved={refreshSummary} />
      <div
        className="animal-media-tabs"
        role="tablist"
        aria-label={tr("Animal media")}
      >
        {(["gallery", "moments"] as const).map((tab, index, tabs) => (
          <button
            key={tab}
            role="tab"
            id={`animal-${tab}-tab`}
            aria-controls={`animal-${tab}-panel`}
            aria-selected={mediaTab === tab}
            tabIndex={mediaTab === tab ? 0 : -1}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? tabs[0]
                    : e.key === "End"
                      ? tabs[tabs.length - 1]
                      : tabs[
                          (index +
                            (e.key === "ArrowRight" ? 1 : tabs.length - 1)) %
                            tabs.length
                        ];
                setMediaTab(next);
                document.getElementById(`animal-${next}-tab`)?.focus();
              }
            }}
            onClick={() => setMediaTab(tab)}
          >
            {tab === "gallery" ? tr("Gallery") : tr("Moments")}
          </button>
        ))}
      </div>

      <section
        className="profile-panel"
        role="tabpanel"
        id="animal-gallery-panel"
        aria-labelledby="animal-gallery-tab"
        hidden={mediaTab !== "gallery"}
      >
        <div className="profile-section-heading">
          <div>
            <h2>{tr("Gallery")}</h2>
            <p>
              {tr(
                "Approved photos and confirmed moments help local recognition.",
              )}
            </p>
            <p>
              {references?.photos.filter((p) => p.approved).length ?? 0}{" "}
              {tr("approved gallery photos ·")}{" "}
              {
                moments.filter(
                  (r) => r.identityReviewedAt && r.animalReview === "animals",
                ).length
              }{" "}
              {tr("confirmed moments")}
            </p>
          </div>
          {canEdit && (
            <Button
              variant="outline"
              aria-label={tr("Add gallery photos")}
              title={tr("Add gallery photos")}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Plus size={16} /> {tr("Add gallery photos")}
            </Button>
          )}
        </div>
        {canEdit && (
          <>
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              aria-label={tr("Gallery photos for {0}", pet.name)}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void action(async () => {
                  let saved = 0;
                  for (const file of files) {
                    const form = new FormData();
                    form.set("photo", file);
                    const r = await fetch(base + "/references", {
                      method: "POST",
                      body: form,
                    });
                    if (!r.ok) {
                      await reloadPhotos();
                      throw new Error(
                        tr(
                          "{0} saved. {1}",
                          saved,
                          (await r.json()).error ?? "Upload failed.",
                        ),
                      );
                    }
                    saved++;
                  }
                  await reloadPhotos();
                });
              }}
            />
          </>
        )}
        {galleryError ? (
          <p role="alert">
            {tr("Could not load the gallery. Refresh to try again.")}
          </p>
        ) : !references ? (
          <p role="status">{tr("Loading photos…")}</p>
        ) : !references.photos.length ? (
          <p>{tr("No photos in this gallery yet.")}</p>
        ) : null}
        <div className="gallery-thumbnails">
          {mediaTab === "gallery" &&
            references?.photos.slice(0, limit).map((item, index) => (
              <button
                key={item.id}
                aria-haspopup="dialog"
                aria-label={tr(
                  "Open photo {0} of {1}, {2}",
                  index + 1,
                  references.photos.length,
                  item.approved
                    ? "approved for recognition"
                    : "needs confirmation",
                )}
                onClick={() => {
                  setMessage("");
                  setPhotoId(item.id);
                }}
              >
                <Image
                  src={base + "/references/" + item.id}
                  alt=""
                  width={240}
                  height={180}
                  unoptimized
                />
                {item.approved && <CheckCircle2 aria-hidden size={22} />}
              </button>
            ))}
        </div>
        {references && references.photos.length > limit && (
          <Button
            className="gallery-more"
            variant="outline"
            onClick={() => setLimit((n) => n + 24)}
          >
            {tr("Show more photos (")}
            {references.photos.length - limit} {tr("left)")}
          </Button>
        )}
        <dialog
          className="gallery-detail"
          aria-label={tr("Gallery photo")}
          ref={photoDialog}
          onClose={() => setPhotoId(null)}
        >
          <div className="gallery-detail-header">
            <h2>{tr("Gallery photo")}</h2>
            <Button
              variant="outline"
              onClick={() => photoDialog.current?.close()}
            >
              {tr("Close")}
            </Button>
          </div>
          {message && <p role="alert">{message}</p>}
          {photo && (
            <div className="reference-grid">
              <figure>
                <Image
                  src={base + "/references/" + photo.id}
                  alt={tr("{0} gallery photo", pet.name)}
                  width={240}
                  height={180}
                  unoptimized
                />
                <figcaption>
                  {photo.width && photo.height
                    ? `${photo.width} × ${photo.height}`
                    : tr("Earlier preview upload")}{" "}
                  ·{" "}
                  {photo.approved
                    ? tr("Approved reference")
                    : tr("Needs confirmation")}
                </figcaption>
                {photo.hasOriginal && (
                  <a
                    href={base + "/references/" + photo.id + "?original=1"}
                    download
                    className="section-link"
                  >
                    {tr("Download original")}
                  </a>
                )}
                {canEdit && (
                  <div className="gallery-actions">
                    <Button
                      aria-pressed={photo.approved}
                      title={
                        photo.approved
                          ? tr("Remove recognition approval")
                          : tr("Approve for recognition")
                      }
                      className={`training-approval ${photo.approved ? "is-approved" : ""}`}
                      variant={photo.approved ? "outline" : "default"}
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          await save(
                            base + "/references/" + photo.id,
                            { approved: !photo.approved },
                            "PATCH",
                          );
                          await reloadPhotos();
                        })
                      }
                    >
                      {photo.approved ? (
                        <CheckCircle2 size={16} />
                      ) : (
                        <Check size={16} />
                      )}{" "}
                      {photo.approved
                        ? tr("Approved for recognition")
                        : tr("Approve for recognition")}
                    </Button>
                    <Button
                      className="gallery-profile"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          const response = await fetch(
                            base + "/references/" + photo.id,
                          );
                          if (!response.ok)
                            throw new Error(tr("Could not load photo."));
                          const form = new FormData();
                          form.set(
                            "photo",
                            await response.blob(),
                            "profile.webp",
                          );
                          const saved = await fetch(base + "/photo", {
                            method: "POST",
                            body: form,
                          });
                          if (!saved.ok)
                            throw new Error(
                              tr("Could not change profile photo."),
                            );
                          await mutate();
                        })
                      }
                    >
                      <ImagePlus size={15} /> {tr("Use as profile photo")}
                    </Button>
                    <div className="gallery-secondary">
                      <Button
                        className="gallery-move"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          setMessage("");
                          setMoving(photo.id);
                        }}
                      >
                        <ArrowRightLeft size={15} /> {tr("Move")}
                      </Button>
                      <button
                        className="gallery-remove"
                        disabled={busy}
                        aria-label={tr("Remove photo")}
                        title={tr("Remove photo")}
                        onClick={() =>
                          void action(async () => {
                            if (
                              !window.confirm(
                                tr("Remove this photo from the gallery?"),
                              )
                            )
                              return;
                            const r = await fetch(
                              base + "/references/" + photo.id,
                              {
                                method: "DELETE",
                              },
                            );
                            if (!r.ok)
                              throw new Error(tr("Could not remove photo."));
                            await reloadPhotos();
                          })
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                )}
              </figure>
            </div>
          )}
        </dialog>
      </section>
      <section
        className="profile-panel"
        role="tabpanel"
        id="animal-moments-panel"
        aria-labelledby="animal-moments-tab"
        hidden={mediaTab !== "moments"}
      >
        {clipsError ? (
          <p role="alert">
            {tr("Could not load saved moments. Refresh to try again.")}
          </p>
        ) : !clips ? (
          <p role="status">{tr("Loading moments…")}</p>
        ) : (
          <PetMoments
            name={pet.name}
            recordings={moments}
            pets={animals?.pets ?? []}
            editable={canEdit}
            onSaved={savedMoment}
          />
        )}
      </section>
      <dialog
        ref={entryDialog}
        className="move-photo-dialog"
        aria-labelledby="profile-entry-heading"
        onClose={() => setEditing(null)}
      >
        <h2 id="profile-entry-heading">
          {editing === "target"
            ? tr("Target weight")
            : editing === "details"
              ? tr("Edit pet")
              : tr("Record weight")}
        </h2>
        <form
          key={editing ?? "closed"}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void action(async () => {
              if (editing === "target") {
                await save(
                  base,
                  {
                    targetWeightKg: f.get("targetKg")
                      ? Number(f.get("targetKg"))
                      : null,
                  },
                  "PATCH",
                );
                await mutate();
              } else if (editing === "details") {
                await save(
                  base,
                  {
                    name: f.get("name"),
                    sex: f.get("sex"),
                    notes: f.get("notes"),
                    identifyingFeatures: f.get("identifyingFeatures"),
                    dateOfBirth: f.get("dob") || null,
                  },
                  "PATCH",
                );
                await mutate();
              } else {
                await save(base + "/weights", {
                  kg: Number(f.get("kg")),
                  measuredAt: weightTimestamp(
                    String(f.get("date")),
                    preferences.timeZone,
                  ),
                });
                await reloadWeights();
              }
              refreshSummary();
              entryDialog.current?.close();
            });
          }}
        >
          {editing === "target" ? (
            <label>
              {tr("Target weight (kg)")}
              <input
                name="targetKg"
                aria-label={tr("Target weight in kilograms")}
                type="number"
                min="0.001"
                max="2000"
                step="0.001"
                defaultValue={
                  pet.targetWeightGrams != null
                    ? pet.targetWeightGrams / 1000
                    : ""
                }
              />
              <small>
                {tr(
                  "Leave blank to remove the target. This goal does not change feeding automatically.",
                )}
              </small>
            </label>
          ) : editing === "details" ? (
            <>
              <label>
                {tr("Name")}
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={pet.name}
                />
              </label>
              <label>
                {tr("Gender")}
                <select name="sex" defaultValue={pet.sex ?? "unknown"}>
                  <option value="unknown">{tr("Not specified")}</option>
                  <option value="female">{tr("Female")}</option>
                  <option value="male">{tr("Male")}</option>
                </select>
              </label>
              <label>
                {tr("Date of birth")}
                <input
                  type="date"
                  name="dob"
                  max={today}
                  defaultValue={pet.dateOfBirth ?? ""}
                />
              </label>
              <label>
                {tr("Identifying features")}
                <textarea
                  name="identifyingFeatures"
                  rows={3}
                  maxLength={500}
                  defaultValue={pet.identifyingFeatures ?? ""}
                  aria-describedby="feature-help"
                />
              </label>
              <small id="feature-help">
                {tr(
                  "Describe visible markings, ears, tail or collar to help local AI verify matches. Leave out names and contact details.",
                )}
              </small>
              <label>
                {tr("Description")}
                <textarea
                  name="notes"
                  rows={3}
                  maxLength={2000}
                  defaultValue={pet.notes ?? ""}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                {tr("Weight (kg)")}
                <input
                  aria-label={tr("Weight in kilograms")}
                  type="number"
                  name="kg"
                  min="0.001"
                  max="2000"
                  step="0.001"
                  required
                />
              </label>
              <label>
                {tr("Measured on (")}
                {preferences.timeZone})
                <input
                  type="date"
                  name="date"
                  max={today}
                  defaultValue={today}
                  required
                />
              </label>
            </>
          )}
          {message && <p role="alert">{message}</p>}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => entryDialog.current?.close()}
            >
              {tr("Cancel")}
            </Button>
            <Button disabled={busy}>{tr("Save")}</Button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={moveDialog}
        className="move-photo-dialog"
        aria-labelledby="move-photo-heading"
        onClose={() => setMoving(null)}
      >
        <h2 id="move-photo-heading">{tr("Move photo")}</h2>
        <p>
          {tr(
            "Choose the animal this photo belongs to. It will need confirmation in the new gallery.",
          )}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const target = String(
              new FormData(event.currentTarget).get("petId"),
            );
            void action(async () => {
              await save(
                base + "/references/" + moving,
                { petId: target },
                "PATCH",
              );
              moveDialog.current?.close();
              await reloadPhotos();
            });
          }}
        >
          <label>
            {tr("Animal")}
            <select
              name="petId"
              aria-label={tr("Destination animal")}
              required
              defaultValue=""
            >
              <option value="" disabled>
                {tr("Choose an animal")}
              </option>
              {animals?.pets
                .filter((p) => p.id !== id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          {message && <p role="alert">{message}</p>}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => moveDialog.current?.close()}
            >
              {tr("Cancel")}
            </Button>
            <Button disabled={busy}>{tr("Move photo")}</Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
