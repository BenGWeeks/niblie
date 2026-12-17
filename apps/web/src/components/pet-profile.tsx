"use client";
import { useDates } from "./date-preferences";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import useSWR from "swr";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
} from "chart.js";
import { Line, Bar } from "react-chartjs-2";
import { RecordingPlayer } from "./recording-player";
import { MomentAnimals } from "./moment-animals";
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
import type { Pet, Recording, Device } from "@/lib/types";
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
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
  const {date,dateTime}=useDates();
  const base = `/api/v1/pets/${id}`;
  const {
    data: profile,
    error,
    mutate,
  } = useSWR<{ pet: Pet; canEdit: boolean }>(base, read);
  const { data: weights, mutate: reloadWeights } = useSWR<{
    weights: Weight[];
  }>(base + "/weights", read);
  const { data: references, mutate: reloadPhotos } = useSWR<{
    photos: {
      id: string;
      createdAt: string;
      width: number | null;
      height: number | null;
      approved: boolean;
      hasOriginal: boolean;
    }[];
  }>(base + "/references", read, { refreshInterval: 5000 });
  const { data: clips, mutate: reloadClips } = useSWR<{
    recordings: Recording[];
  }>(`/api/v1/recordings?petId=${id}`, read);
  const { data: animals } = useSWR<{ pets: Pet[] }>("/api/v1/pets", read);
  const { data: devices } = useSWR<{ devices: Device[] }>(
    "/api/v1/devices",
    read,
  );
  const [mediaTab, setMediaTab] = useState<"gallery" | "moments">("gallery");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState<Recording | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const moveDialog = useRef<HTMLDialogElement>(null);
  const entryDialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<"birthday" | "weight" | "sex" | "target" | null>(null);
  useEffect(() => {
    if (editing && !entryDialog.current?.open) entryDialog.current?.showModal();
  }, [editing]);
  const [moving, setMoving] = useState<string | null>(null);
  useEffect(() => {
    if (moving && !moveDialog.current?.open) moveDialog.current?.showModal();
  }, [moving]);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    if (!video) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVideo(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [video]);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      setMessage("Saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <div className="animal-profile">
        <Link href="/app/pets">← Our animals</Link>
        <p role="alert">{error.message}</p>
      </div>
    );
  if (!profile)
    return (
      <div className="animal-profile">
        <p role="status">Opening their little world…</p>
      </div>
    );
  const { pet, canEdit } = profile;
  const history = weights?.weights ?? [];
  const moments = clips?.recordings ?? [];
  const days = Array.from({ length: 14 }, (_, i) =>
    new Date(new Date(today).getTime() - (13 - i) * 86400000)
      .toISOString()
      .slice(0, 10),
  );
  return (
    <div className="animal-profile">
      <Link href="/app/pets" className="section-link profile-back-link">
        <ArrowLeft size={18} /> Our animals
      </Link>
      <header className="profile-header">
        <PetPortrait
          key={pet.photoFilename ?? id}
          pet={pet}
          editable={canEdit}
        />
        <div>
          <p className="tiny-label">{pet.species}</p>
          <div className="profile-birthday"><span>{pet.sex === "female" ? "Female" : pet.sex === "male" ? "Male" : "Sex not added"}</span>{canEdit && <Button size="icon" variant="ghost" aria-label="Edit animal sex" onClick={()=>setEditing("sex")}><Pencil size={16}/></Button>}</div>
          <h1>{pet.name}</h1>
          <p>{pet.notes || "Their own little corner of home."}</p>
          <div className="profile-birthday">
            <span>
              {pet.dateOfBirth
                ? `Born ${date(pet.dateOfBirth)}`
                : "Date of birth not added"}
            </span>
            {canEdit && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Edit date of birth"
                onClick={() => {
                  setMessage("");
                  setEditing("birthday");
                }}
              >
                <Pencil size={16} />
              </Button>
            )}
          </div>
        </div>
      </header>
      {message && (
        <p role="status" aria-live="polite">
          {message}
        </p>
      )}
      <section className="profile-panel">
        <div className="profile-section-heading">
          <h2>Weight, over time</h2>
          {canEdit && (
            <Button
              variant="outline"
              onClick={() => {
                setMessage("");
                setEditing("weight");
              }}
            >
              <Plus size={16} /> Add weight
            </Button>
          )}
        </div>
        <div className="profile-birthday"><span>Target weight: {pet.targetWeightGrams != null ? `${pet.targetWeightGrams / 1000} kg` : "Not set"}</span>{canEdit && <Button size="icon" variant="ghost" aria-label="Edit target weight" onClick={() => {setMessage("");setEditing("target");}}><Pencil size={16}/></Button>}</div>
        <div className="profile-chart">
          <Line
            aria-label={`${pet.name}'s weight history`}
            plugins={[{id: "targetWeight", afterDatasetsDraw(chart) {if (pet.targetWeightGrams == null) return; const y = chart.scales.y.getPixelForValue(pet.targetWeightGrams / 1000), {left, right, top, bottom} = chart.chartArea; if (y < top || y > bottom) return; const ctx = chart.ctx; ctx.save(); ctx.strokeStyle = "#a16a28"; ctx.lineWidth = 2; ctx.setLineDash([7,5]); ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(right,y); ctx.stroke(); ctx.restore(); }}]}

            data={{
              labels: history.map((w) =>
                date(w.measuredAt),
              ),
              datasets: [

                {
                  label: "Weight (kg)",
                  data: history.map((w) => w.grams / 1000),
                  borderColor: "#477b61",
                  backgroundColor: "#477b61",
                  tension: 0.25,
                },
              ],
            }}
            options={{
              maintainAspectRatio: false,
              scales: { y: { title: { display: true, text: "kg" }, ...(pet.targetWeightGrams != null ? {suggestedMin: pet.targetWeightGrams / 1000 - 0.2, suggestedMax: pet.targetWeightGrams / 1000 + 0.2} : {}) } },
            }}
          />
        </div>
        {!history.length && <p>No measured weights yet.</p>}
      </section>
      <AnimalNotes id={id} editable={canEdit}/>
      <section className="profile-panel">
        <h2>Feeding activity</h2>
        <p>
          Saved recordings labelled as {pet.name}, over the last 14 UTC days.
          These counts do not measure meals or grams eaten.
        </p>
        <div className="profile-chart">
          <Bar
            aria-label={`${pet.name}'s recorded activity`}
            data={{
              labels: days.map((d) => d.slice(5)),
              datasets: [
                {
                  label: "Labelled recordings",
                  data: days.map(
                    (d) =>
                      moments.filter((r) => r.startedAt.slice(0, 10) === d)
                        .length,
                  ),
                  backgroundColor: "#85a484",
                  borderRadius: 6,
                },
              ],
            }}
            options={{
              maintainAspectRatio: false,
              scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
            }}
          />
        </div>
        <p>
          Food intake: not estimated. Based on the latest 100 matching
          recordings.
        </p>
      </section>
      <div className="animal-media-tabs" role="tablist" aria-label="Animal media">{(["gallery", "moments"] as const).map(tab => <button key={tab} role="tab" id={`animal-${tab}-tab`} aria-controls={`animal-${tab}-panel`} aria-selected={mediaTab === tab} tabIndex={mediaTab === tab ? 0 : -1} onKeyDown={e => {if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {e.preventDefault(); const next = e.key === "Home" ? "gallery" : e.key === "End" ? "moments" : tab === "gallery" ? "moments" : "gallery"; setMediaTab(next); document.getElementById(`animal-${next}-tab`)?.focus();}}} onClick={() => setMediaTab(tab)}>{tab === "gallery" ? "Gallery" : "Moments"}</button>)}</div>
      <section className="profile-panel" role="tabpanel" id="animal-gallery-panel" aria-labelledby="animal-gallery-tab" hidden={mediaTab !== "gallery"}>
        <div className="profile-section-heading">
          <div>
            <h2>Gallery</h2>
            <p>Approved photos and confirmed moments help local recognition.</p><p>{references?.photos.filter(p=>p.approved).length??0} approved gallery photos · {moments.filter(r=>r.identityReviewedAt&&r.animalReview==="animals").length} confirmed moments</p>
          </div>
          {canEdit && (
            <Button
              variant="outline"
              size="icon"
              aria-label="Add gallery photos"
              title="Add gallery photos"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Plus size={20} />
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
              aria-label={`Gallery photos for ${pet.name}`}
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
                        `${saved} saved. ${(await r.json()).error ?? "Upload failed."}`,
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
        <div className="reference-grid">
          {references?.photos.map((p) => (
            <figure key={p.id}>
              <Image
                src={base + "/references/" + p.id}
                alt={`${pet.name} gallery photo`}
                width={240}
                height={180}
                unoptimized
              />
              <figcaption>
                {p.width && p.height
                  ? `${p.width} × ${p.height}`
                  : "Earlier preview upload"}{" "}
                · {p.approved ? "Approved reference" : "Needs confirmation"}
              </figcaption>
              {p.hasOriginal && (
                <a
                  href={base + "/references/" + p.id + "?original=1"}
                  download
                  className="section-link"
                >
                  Download original
                </a>
              )}
              {canEdit && (
                <div className="gallery-actions">
                  <Button
                    className={`training-approval ${p.approved ? "is-approved" : ""}`}
                    variant={p.approved ? "outline" : "default"}
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        await save(
                          base + "/references/" + p.id,
                          { approved: !p.approved },
                          "PATCH",
                        );
                        await reloadPhotos();
                      })
                    }
                  >
                    {p.approved ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      <Check size={16} />
                    )}{" "}
                    {p.approved
                      ? "Approved for recognition"
                      : "Approve for recognition"}
                  </Button>
                  <Button
                    className="gallery-profile"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        const response = await fetch(
                          base + "/references/" + p.id,
                        );
                        if (!response.ok)
                          throw new Error("Could not load photo.");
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
                          throw new Error("Could not change profile photo.");
                        await mutate();
                      })
                    }
                  >
                    <ImagePlus size={15} /> Use as profile photo
                  </Button>
                  <div className="gallery-secondary">
                    <Button
                      className="gallery-move"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setMessage("");
                        setMoving(p.id);
                      }}
                    >
                      <ArrowRightLeft size={15} /> Move
                    </Button>
                    <button
                      className="gallery-remove"
                      aria-label="Remove photo"
                      title="Remove photo"
                      onClick={() =>
                        void action(async () => {
                          const r = await fetch(base + "/references/" + p.id, {
                            method: "DELETE",
                          });
                          if (!r.ok) throw new Error("Could not remove photo.");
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
          ))}
        </div>
      </section>
      <section className="profile-panel" role="tabpanel" id="animal-moments-panel" aria-labelledby="animal-moments-tab" hidden={mediaTab !== "moments"}>
        <h2>{pet.name}’s little moments</h2>
        <p>
          Correct the animal label when a recording has been assigned
          incorrectly.
        </p>
        {!moments.length && (
          <p>
            No moments labelled as {pet.name} yet.{" "}
            <Link href="/app/recordings">Browse all moments</Link> to identify
            an unlabelled clip.
          </p>
        )}
        {moments.map((r) => (
          <article className="profile-moment" key={r.id}>
            <button
              className="profile-clip"
              onClick={() => setVideo(r)}
              aria-label="Play recording"
            >
              <Image
                src={`/api/v1/recordings/${r.id}/thumbnail`}
                alt="Recording thumbnail"
                width={160}
                height={90}
                unoptimized
              />
            </button>
            <div>
              <p>
                {dateTime(r.startedAt)} ·{" "}
                {devices?.devices.find((d) => d.id === r.deviceId)?.name ??
                  "Device"}
              </p>
              <p>
                {r.durationSeconds}s ·{" "}
                {r.estimatedGrams == null
                  ? "Intake not estimated"
                  : `~${r.estimatedGrams} g (estimate)`}
              </p>
              <MomentAnimals recording={r} pets={animals?.pets ?? []} editable={canEdit} onSaved={reloadClips} />
            </div>
          </article>
        ))}
      </section>
      <dialog
        ref={entryDialog}
        className="move-photo-dialog"
        aria-labelledby="profile-entry-heading"
        onClose={() => setEditing(null)}
      >
        <h2 id="profile-entry-heading">
          {editing === "target" ? "Target weight" : editing === "birthday" ? "Date of birth" : editing === "sex" ? "Animal sex" : "Add weight"}
        </h2>
        <form
          key={editing ?? "closed"}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void action(async () => {
              if (editing === "target") {
                await save(base, {targetWeightKg: f.get("targetKg") ? Number(f.get("targetKg")) : null}, "PATCH");
                await mutate();
              } else if (editing === "sex") {
                await save(base, {sex:f.get("sex")}, "PATCH");
                await mutate();
              } else if (editing === "birthday") {
                await save(
                  base,
                  { dateOfBirth: f.get("dob") || null },
                  "PATCH",
                );
                await mutate();
              } else {
                await save(base + "/weights", {
                  kg: Number(f.get("kg")),
                  measuredAt: new Date(
                    String(f.get("date")) + "T00:00:00",
                  ).toISOString(),
                });
                await reloadWeights();
              }
              entryDialog.current?.close();
            });
          }}
        >
          {editing === "target" ? <label>Target weight (kg)<input name="targetKg" aria-label="Target weight in kilograms" type="number" min="0.001" max="2000" step="0.001" defaultValue={pet.targetWeightGrams != null ? pet.targetWeightGrams / 1000 : ""}/><small>Leave blank to remove the target. This goal does not change feeding automatically.</small></label> : editing === "sex" ? <label>Sex<select name="sex" aria-label="Animal sex" defaultValue={pet.sex??"unknown"}><option value="unknown">Unknown</option><option value="female">Female</option><option value="male">Male</option></select></label> : editing === "birthday" ? (
            <label>
              Date of birth
              <input
                type="date"
                name="dob"
                max={today}
                defaultValue={pet.dateOfBirth ?? ""}
              />
            </label>
          ) : (
            <>
              <label>
                Weight (kg)
                <input
                  aria-label="Weight in kilograms"
                  type="number"
                  name="kg"
                  min="0.001"
                  max="2000"
                  step="0.001"
                  required
                />
              </label>
              <label>
                Measured on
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
              Cancel
            </Button>
            <Button disabled={busy}>Save</Button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={moveDialog}
        className="move-photo-dialog"
        aria-labelledby="move-photo-heading"
        onClose={() => setMoving(null)}
      >
        <h2 id="move-photo-heading">Move photo</h2>
        <p>
          Choose the animal this photo belongs to. It will need confirmation in
          the new gallery.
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
              await reloadPhotos();
              moveDialog.current?.close();
            });
          }}
        >
          <label>
            Animal
            <select
              name="petId"
              aria-label="Destination animal"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Choose an animal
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
              Cancel
            </Button>
            <Button disabled={busy}>Move photo</Button>
          </div>
        </form>
      </dialog>
      {video && <RecordingPlayer recording={video} onClose={()=>setVideo(null)}/>}
    </div>
  );
}
