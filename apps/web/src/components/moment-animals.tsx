"use client";
import { useTranslate } from "@/components/language";

import { MomentShare } from "./moment-share";
import { MomentKeyframes } from "./moment-keyframes";
import { useDates } from "./date-preferences";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AlertCircle,
  Check,
  CircleHelp,
  EyeOff,
  Pencil,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { momentAnimalIds, type Pet, type Recording } from "@/lib/types";
import { Button } from "./ui/button";
import { reviewExpectation } from "@/lib/training-queue";
const identities = momentAnimalIds;
function Portrait({ pet }: { pet: Pet }) {
  return pet.photoFilename ? (
    <Image
      src={`/api/v1/pets/${pet.id}/photo`}
      alt=""
      width={44}
      height={44}
      unoptimized
    />
  ) : (
    <span className="moment-pet-placeholder" aria-hidden="true">
      {pet.species.toLowerCase() === "goat" ? "🐐" : "🐈"}
    </span>
  );
}
export function MomentAnimals({
  recording,
  pets,
  editable,
  onSaved,
}: {
  recording: Recording;
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const tr = useTranslate();

  const [open, setOpen] = useState(false);
  const animals = pets.filter((p) => identities(recording).includes(p.id));
  const hasExplicitIdentity = !!(recording.petId || recording.petIds?.length);
  const suggested =
    !recording.identityReviewedAt &&
    !hasExplicitIdentity &&
    !!recording.recognition?.matches.length;
  const reviewed =
    hasExplicitIdentity ||
    !!recording.identityReviewedAt ||
    recording.animalReview === "none";
  return (
    <div className="moment-animals">
      {recording.source === "animal-camera" &&
        !recording.identityReviewedAt &&
        !hasExplicitIdentity && (
          <span
            className="ai-detection-badge"
            title={
              suggested
                ? tr(
                    "Visual identity match from approved photos and confirmed moments; needs your confirmation",
                  )
                : (recording.recognition?.reason ??
                  tr("AI detected an animal; identity has not been determined"))
            }
            aria-label={
              suggested
                ? tr("AI suggested identity")
                : tr("AI detected an animal")
            }
          >
            <Sparkles size={13} /> {suggested ? tr("AI match") : tr("AI")}
          </span>
        )}
      <div className="moment-pet-links">
        {animals.map((p) => (
          <Link
            key={p.id}
            href={`/app/pets/${p.id}`}
            className={`moment-pet-chip ${suggested ? "is-ai-suggestion" : ""}`}
            title={
              suggested
                ? tr("AI suggestion — please confirm")
                : tr("Confirmed identity")
            }
            aria-label={tr("View {0}'s profile", p.name)}
          >
            <Portrait pet={p} />
            <span>{p.name}</span>
          </Link>
        ))}
      </div>
      {recording.animalReview === "none" && (
        <span className="moment-pet-chip">
          <EyeOff size={18} /> {tr("No animals")}
        </span>
      )}
      {editable ? (
        <button
          className="moment-identify"
          onClick={() => setOpen(true)}
          aria-label={
            reviewed
              ? tr("Review animals in this moment")
              : suggested
                ? tr("Confirm suggested animals")
                : tr("Who’s visiting?")
          }
        >
          {reviewed ? <Pencil size={14} /> : <Sparkles size={16} />}{" "}
          {reviewed
            ? tr("Review")
            : suggested
              ? tr("Confirm")
              : tr("Who’s visiting?")}
        </button>
      ) : (
        !reviewed && <span className="muted">{tr("Unidentified visitor")}</span>
      )}
      {open && (
        <MomentDialog
          recording={recording}
          pets={pets}
          editable={editable}
          onSaved={onSaved}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
export function MomentDialog({
  recording: initialRecording,
  pets,
  editable,
  onSaved,
  onClose,
  initialSelection,
}: {
  recording: Recording;
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
  onClose: () => void;
  initialSelection?: string[];
}) {
  const tr = useTranslate();

  const { dateTime } = useDates();
  // A background refresh must not change the labels this reviewer opened.
  const [recording] = useState(initialRecording);
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [selected, setSelected] = useState(
    initialSelection ?? identities(recording),
  );
  const [noAnimals, setNoAnimals] = useState(recording.animalReview === "none");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [mediaError, setMediaError] = useState(false),
    [ready, setReady] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function keep() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/v1/recordings/" + encodeURIComponent(recording.id),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keep: true }),
        },
      );
      if (!response.ok) throw Error();
      await onSaved();
      dialog.current?.close();
    } catch {
      setError(tr("Could not keep this clip."));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/recordings/${recording.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...reviewExpectation(recording),
          ...(noAnimals ? { noAnimals: true } : { petIds: selected }),
        }),
      });
      if (response.status === 409) await onSaved();
      if (!response.ok)
        throw new Error(
          (await response.json()).error ??
            tr("Please try saving your correction again."),
        );
      await onSaved();
      dialog.current?.close();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tr("Please try saving your correction again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="animal-review-dialog moment-dialog"
      aria-label={tr("A little moment")}
      onClose={onClose}
    >
      <header className="animal-review-heading">
        <div>
          <h2>{tr("A little moment")}</h2>
          <p className="moment-date">
            {dateTime(recording.startedAt)} · {recording.durationSeconds}s
          </p>
        </div>
        <div className="moment-header-actions">
          <MomentShare id={recording.id} />
          <button
            aria-label={tr("Close moment")}
            onClick={() => dialog.current?.close()}
          >
            <X size={22} />
          </button>
        </div>
      </header>
      {editable && recording.routineRule && recording.routineMatch && (
        <Button disabled={busy} onClick={keep}>
          {tr("Keep for normal retention")}
        </Button>
      )}
      <video
        aria-label={tr("Moment playback")}
        key={recording.id}
        ref={video}
        controls
        autoPlay
        playsInline
        preload="metadata"
        src={`/api/v1/recordings/${recording.id}/media`}
        onLoadedMetadata={() => {
          setReady(true);
          setMediaError(false);
        }}
        onError={() => setMediaError(true)}
      />
      <div
        className="moment-review-body"
        role="region"
        aria-label={tr("Keyframes and animals")}
        tabIndex={0}
      >
        {!ready && !mediaError && (
          <p role="status">{tr("Loading your moment…")}</p>
        )}
        {mediaError && (
          <div className="inline-error" role="alert">
            <AlertCircle size={22} />
            <div>
              <strong>{tr("We couldn’t play this moment.")}</strong>
              <p>
                {tr(
                  "The video may be temporarily unavailable. Try loading it again.",
                )}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setMediaError(false);
                  setReady(false);
                  video.current?.load();
                }}
              >
                <RefreshCw size={16} /> {tr("Retry playback")}
              </Button>
            </div>
          </div>
        )}
        <h3 className="moment-review-title">{tr("Who’s visiting?")}</h3>
        {!recording.identityReviewedAt &&
        !recording.petId &&
        !recording.petIds?.length &&
        recording.recognition?.matches.length ? (
          <p className="identity-suggestion-info">
            <Sparkles size={16} />{" "}
            {tr(
              "AI suggests {0}. Check before saving.",
              pets
                .filter((p) =>
                  recording.recognition!.matches.some((m) => m.petId === p.id),
                )
                .map((p) => p.name)
                .join(" " + tr("and") + " "),
            )}
          </p>
        ) : null}
        <p>
          {editable
            ? tr("Choose everyone you can see.")
            : tr("The animals currently identified in this moment.")}
        </p>
        {!recording.identityReviewedAt &&
        !recording.petId &&
        !recording.petIds?.length &&
        recording.recognition?.status === "uncertain" ? (
          <p className="muted">
            {tr(
              "AI could not make a reliable identity match. Confirming who is here helps future matching.",
            )}
          </p>
        ) : null}
        {editable ? (
          <>
            <div className="animal-review-choices">
              {pets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={selected.includes(p.id)}
                  onClick={() => {
                    setNoAnimals(false);
                    setSelected((s) =>
                      s.includes(p.id)
                        ? s.filter((id) => id !== p.id)
                        : [...s, p.id],
                    );
                  }}
                >
                  <Portrait pet={p} />
                  <span>{p.name}</span>
                  {selected.includes(p.id) && <Check size={16} />}
                </button>
              ))}
            </div>
            <div className="animal-review-outcomes">
              <button
                type="button"
                aria-pressed={noAnimals}
                onClick={() => {
                  setSelected([]);
                  setNoAnimals(true);
                }}
              >
                <EyeOff size={18} /> {tr("No animals")}
              </button>
              <button
                type="button"
                aria-pressed={!noAnimals && !selected.length}
                onClick={() => {
                  setSelected([]);
                  setNoAnimals(false);
                }}
              >
                <CircleHelp size={18} /> {tr("I’m not sure")}
              </button>
            </div>
          </>
        ) : (
          <div className="moment-pet-links">
            {pets
              .filter((p) => selected.includes(p.id))
              .map((p) => (
                <Link
                  key={p.id}
                  className="moment-pet-chip"
                  href={`/app/pets/${p.id}`}
                >
                  <Portrait pet={p} />
                  {p.name}
                </Link>
              ))}
            {noAnimals
              ? tr("No animals")
              : !selected.length
                ? tr("Unidentified visitor")
                : null}
          </div>
        )}
        <h3 className="moment-frames-title">{tr("Jump to a frame")}</h3>
        <MomentKeyframes
          key={`frames-${recording.id}`}
          id={recording.id}
          onSeek={(seconds) => {
            if (video.current) {
              video.current.currentTime = seconds;
              video.current.pause();
            }
          }}
        />
      </div>
      {editable && (
        <>
          {error && (
            <div className="inline-error" role="alert">
              <AlertCircle size={22} />
              <div>
                <strong>{tr("Your correction wasn’t saved.")}</strong>
                <p>
                  {error === "The request could not be completed."
                    ? tr(
                        "Something went wrong while saving. Your selection is still here—please try again.",
                      )
                    : error}
                </p>
              </div>
            </div>
          )}
          <footer className="animal-review-actions">
            <Button variant="outline" onClick={() => dialog.current?.close()}>
              {tr("Cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {busy
                ? tr("Saving…")
                : noAnimals
                  ? tr("Confirm no animals")
                  : selected.length
                    ? tr("Save familiar faces")
                    : tr("Leave unidentified")}
            </Button>
          </footer>
        </>
      )}
    </dialog>
  );
}
