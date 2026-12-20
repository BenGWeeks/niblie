"use client";
import { ModalDialog } from "./modal-dialog";
import { FoodCalibration } from "./food-calibration";
import { useRef, useState } from "react";
import Link from "next/link";
import { SettingsTabs } from "./settings-tabs";
import Image from "next/image";
import useSWR from "swr";
import {
  ArrowLeft,
  ImagePlus,
  Pencil,
  Sparkles,
  ExternalLink,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Wheat,
} from "lucide-react";
import { Button } from "./ui/button";
import {
  mergeNutrition,
  nutrientFields,
  type FoodNutrition,
} from "@/lib/food-nutrition";
import type { Food, FoodPhoto } from "@/lib/food-types";
type Profile = { food: Food; photos: FoodPhoto[]; canEdit: boolean };
async function read(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw Error("Could not load food details.");
  return r.json();
}
export function FoodProfile({ id }: { id: string }) {
  const base = `/api/v1/foods/${id}`,
    { data, error, mutate } = useSWR<Profile>(base, read);
  const [editing, setEditing] = useState(false),
    input = useRef<HTMLInputElement>(null);
  const [uploadRole, setUploadRole] = useState<"front" | "label">("front"),
    [busy, setBusy] = useState(false),
    [reading, setReading] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false),
    [draft, setDraft] = useState<{
      name?: string | null;
      brand?: string | null;
      flavour?: string | null;
      nutrition: FoodNutrition;
    } | null>(null);
  function closeEditor() {
    setEditing(false);
    setDraft(null);
    setFailed(false);
    setMessage("");
  }
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await fn();
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <p role="alert">
        Could not load food details. Please refresh to try again.
      </p>
    );
  if (!data) return <p role="status">Opening food details…</p>;
  const { food, photos, canEdit } = data,
    front = photos.find((p) => p.role === "front"),
    nutrition = food.nutrition ?? {},
    values = mergeNutrition(nutrition, draft?.nutrition);
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent([food.brand, food.name, food.flavour, "pet food nutrition analytical constituents"].filter(Boolean).join(" "))}`;
  return (
    <div className="animal-profile food-profile">
      <Link href="/app/foods" className="section-link profile-back-link">
        <ArrowLeft size={18} /> Food cupboard
      </Link>
      <header className="profile-section-heading">
        <div>
          <p className="tiny-label">{food.brand || "FOOD"}</p>
          <h1>{food.name}</h1>
          <p>{food.flavour || "Flavour not added"}</p>
        </div>
        {canEdit && (
          <Button
            variant="outline"
            disabled={busy || reading}
            onClick={() => {
              setDraft(null);
              setMessage("");
              setEditing(true);
            }}
          >
            <Pencil size={16} /> Edit food & nutrition
          </Button>
        )}
      </header>
      <SettingsTabs view="foods" />
      <nav className="food-jumps" aria-label="Food sections">
        <a href="#food-nutrition">Nutrition</a>
        <a href="#food-calibration">Calibration</a>
        <a href="#food-packaging">Packaging</a>
      </nav>
      {message && (
        <div
          className={failed ? "inline-error" : "food-notice"}
          role={failed ? "alert" : "status"}
        >
          {failed && <AlertCircle size={20} />} {message}
        </div>
      )}
      <div className="food-profile-grid">
        <section className="profile-panel">
          <div className="food-packshot food-packshot-large">
            {front ? (
              <Image
                loading="eager"
                src={`${base}/photos/${front.id}`}
                alt={`${food.name} front packaging`}
                width={640}
                height={640}
                unoptimized
              />
            ) : (
              <div>
                <Wheat size={64} />
                <p>Add the front of the bag</p>
              </div>
            )}
          </div>
          <FoodCalibration
            id={id}
            name={[food.name, food.flavour].filter(Boolean).join(" · ")}
            editable={canEdit}
          />
          <div className="profile-section-heading">
            <h2 id="food-packaging" tabIndex={-1}>
              Packaging photos
            </h2>
          </div>
          <div className="food-photo-grid">
            {photos.map((photo) => (
              <figure key={photo.id}>
                <a
                  href={`${base}/photos/${photo.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Image
                    src={`${base}/photos/${photo.id}`}
                    alt={
                      photo.role === "front"
                        ? "Front of packaging"
                        : "Nutritional label"
                    }
                    width={220}
                    height={220}
                    unoptimized
                  />
                </a>
                <figcaption>
                  {photo.role === "front" ? "Front" : "Label"}
                  {canEdit && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${photo.role} packaging photo`}
                      disabled={busy || reading}
                      onClick={() => {
                        if (
                          !window.confirm(
                            "Remove this packaging photo? You will need to upload it again to restore it.",
                          )
                        )
                          return;
                        void action(async () => {
                          const r = await fetch(`${base}/photos/${photo.id}`, {
                            method: "DELETE",
                          });
                          if (!r.ok) throw Error("Could not remove photo.");
                          await mutate();
                        });
                      }}
                    >
                      <Trash2 size={15} />
                    </Button>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
          {canEdit && (
            <>
              <div className="food-upload-actions">
                <Button
                  variant="outline"
                  disabled={busy || reading}
                  onClick={() => {
                    setUploadRole("front");
                    input.current?.click();
                  }}
                >
                  <ImagePlus size={16} /> Add front photo
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || reading}
                  onClick={() => {
                    setUploadRole("label");
                    input.current?.click();
                  }}
                >
                  <ImagePlus size={16} /> Add label photo
                </Button>
              </div>
              <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file)
                    void action(async () => {
                      const form = new FormData();
                      form.set("photo", file);
                      form.set("role", uploadRole);
                      const r = await fetch(base + "/photos", {
                        method: "POST",
                        body: form,
                      });
                      if (!r.ok)
                        throw Error(
                          (await r.json()).error ?? "Could not upload photo.",
                        );
                      await mutate();
                      setMessage("Packaging photo saved privately.");
                    });
                }}
              />
            </>
          )}
          <p className="food-help">
            Original photos are retained privately. Front images are displayed
            without cropping the packaging.
          </p>
        </section>
        <section className="profile-panel">
          <div className="profile-section-heading">
            <h2 id="food-nutrition" tabIndex={-1}>
              Nutrition
            </h2>
            <span
              className={`food-review-status ${nutrition.reviewed ? "is-reviewed" : ""}`}
            >
              {nutrition.reviewed ? (
                <>
                  <CheckCircle2 size={14} /> Reviewed
                </>
              ) : (
                "Needs review"
              )}
            </span>
          </div>
          <p className="food-help">
            Analytical constituents as fed · percentages per 100 g. Unknown
            values remain blank.
          </p>
          <dl className="food-nutrients">
            {nutrientFields.map(([key, label, unit]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  {nutrition[key] == null ? "—" : `${nutrition[key]} ${unit}`}
                </dd>
              </div>
            ))}
          </dl>
          {nutrition.ingredients && (
            <div className="food-copy">
              <h3>Ingredients</h3>
              <p>{nutrition.ingredients}</p>
            </div>
          )}
          {nutrition.additives && (
            <div className="food-copy">
              <h3>Additives</h3>
              <p>{nutrition.additives}</p>
            </div>
          )}
          {nutrition.feedingGuidelines && (
            <div className="food-copy">
              <h3>Manufacturer feeding guide</h3>
              <p>{nutrition.feedingGuidelines}</p>
            </div>
          )}
          <div className="food-source-actions">
            <a
              className="section-link"
              href={searchUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} /> Find product online
            </a>
            {nutrition.sourceUrl && (
              <a
                className="section-link"
                href={nutrition.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} /> Saved nutrition source
              </a>
            )}
          </div>
          {canEdit && (
            <Button
              disabled={reading || busy || !photos.length}
              onClick={async () => {
                setReading(true);
                setMessage("");
                setFailed(false);
                try {
                  const r = await fetch(base + "/extract", { method: "POST" });
                  const d = await r.json();
                  if (!r.ok) throw Error(d.error ?? "Could not read labels.");
                  setDraft(d.draft);
                  setEditing(true);
                } catch (e) {
                  setFailed(true);
                  setMessage(
                    e instanceof Error ? e.message : "Could not read labels.",
                  );
                } finally {
                  setReading(false);
                }
              }}
            >
              <Sparkles size={17} />
              {reading ? "Reading labels locally…" : "Read packaging with AI"}
            </Button>
          )}
          {canEdit && (
            <p className="food-help food-ai-help">
              Review the draft before saving. Missing calorie information stays
              blank.
            </p>
          )}
        </section>
      </div>
      {editing && (
        <ModalDialog
          busy={busy}
          onClose={closeEditor}
          className="food-editor-dialog"
          aria-labelledby="food-editor-title"
        >
          <header>
            <h2 id="food-editor-title">Edit food & nutrition</h2>
            <Button
              aria-label="Close food editor"
              variant="ghost"
              type="button"
              size="icon"
              disabled={busy}
              onClick={closeEditor}
            >
              <X size={20} />
            </Button>
          </header>
          {draft && (
            <p className="food-ai-draft">
              <Sparkles size={18} /> AI draft · check every value against the
              packaging before saving.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action(async () => {
                const edited: FoodNutrition = {
                  sourceKind: draft
                    ? "label"
                    : (nutrition.sourceKind ?? "manual"),
                  reviewed: f.get("reviewed") === "on",
                  ingredients: String(f.get("ingredients") ?? ""),
                  additives: String(f.get("additives") ?? ""),
                  feedingGuidelines: String(f.get("feedingGuidelines") ?? ""),
                  sourceUrl: String(f.get("sourceUrl") ?? "").trim() || null,
                };
                for (const [key] of nutrientFields)
                  edited[key] = f.get(key) ? Number(f.get(key)) : null;
                const r = await fetch(base, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: f.get("name"),
                    brand: f.get("brand"),
                    flavour: f.get("flavour"),
                    nutrition: edited,
                  }),
                });
                if (!r.ok)
                  throw Error((await r.json()).error ?? "Could not save food.");
                await mutate();
                setEditing(false);
                setDraft(null);
                setMessage("Food and nutrition saved.");
              });
            }}
          >
            <div className="food-edit-grid">
              <label>
                Food name
                <input
                  name="name"
                  defaultValue={draft?.name?.trim() || food.name}
                  maxLength={100}
                  required
                />
              </label>
              <label>
                Brand
                <input
                  name="brand"
                  defaultValue={draft?.brand?.trim() || food.brand || ""}
                  maxLength={100}
                />
              </label>
              <label>
                Flavour
                <input
                  name="flavour"
                  defaultValue={draft?.flavour?.trim() || food.flavour || ""}
                  maxLength={120}
                />
              </label>
              {nutrientFields.map(([key, label, unit]) => (
                <label key={key}>
                  {label} ({unit})
                  <input
                    name={key}
                    type="number"
                    min={key === "energyKcalPer100g" ? "0.001" : "0"}
                    max={key === "energyKcalPer100g" ? "1000" : "100"}
                    step="0.001"
                    defaultValue={values[key] ?? ""}
                  />
                </label>
              ))}
            </div>
            <label>
              Ingredients
              <textarea
                name="ingredients"
                maxLength={6000}
                defaultValue={values.ingredients ?? ""}
              />
            </label>
            <label>
              Additives
              <textarea
                name="additives"
                maxLength={6000}
                defaultValue={values.additives ?? ""}
              />
            </label>
            <label>
              Manufacturer feeding guide
              <textarea
                name="feedingGuidelines"
                maxLength={6000}
                defaultValue={values.feedingGuidelines ?? ""}
              />
            </label>
            <label>
              Source URL
              <input
                name="sourceUrl"
                type="url"
                maxLength={2000}
                defaultValue={values.sourceUrl ?? nutrition.sourceUrl ?? ""}
              />
            </label>
            <label className="food-review-check">
              <input
                name="reviewed"
                type="checkbox"
                defaultChecked={!draft && !!nutrition.reviewed}
              />{" "}
              I checked these values against the packaging or exact product
              source.
            </label>
            {failed && message && (
              <p role="alert" className="inline-error">
                {message}
              </p>
            )}
            <div className="dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={closeEditor}
              >
                Cancel
              </Button>
              <Button disabled={busy}>{busy ? "Saving…" : "Save food"}</Button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
