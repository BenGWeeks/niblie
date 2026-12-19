"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Pencil,
  Play,
  SkipForward,
  Sparkles,
} from "lucide-react";
import { needsIdentityReview } from "@/lib/moment-activity";
import { momentAnimalIds, type Pet, type Recording } from "@/lib/types";
import { Button } from "./ui/button";
import { useDates } from "./date-preferences";
export function AITraining({
  recordings,
  pets,
  editable,
  onSaved,
}: {
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pointer = useRef<{ x: number; y: number } | null>(null),
    { dateTime } = useDates();
  const queue = recordings.filter(
      (r) => needsIdentityReview(r) && !skipped.includes(r.id),
    ),
    recording = reviewId ? queue.find((r) => r.id === reviewId) : queue[0];
  const guesses = recording
    ? pets.filter((p) => momentAnimalIds(recording).includes(p.id))
    : [];
  function cancelCorrection() {
    setReviewId(null);
    setError("");
  }
  const correct = reviewId !== null;
  const correction = useRef<HTMLElement>(null);
  const identify = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  function correctGuess() {
    if (!recording) return;
    setReviewId(recording.id);
    setSelected(guesses.map((p) => p.id));
    setError("");
    card.current?.querySelector("video")?.pause();
    requestAnimationFrame(() => {
      card.current?.scrollIntoView({ block: "start" });
      correction.current?.focus({ preventScroll: true });
    });
  }
  function returnToActions() {
    cancelCorrection();
    requestAnimationFrame(() => identify.current?.focus());
  }
  function focusNext() {
    requestAnimationFrame(() => card.current?.focus());
  }
  async function save(action: "reject" | "confirm" | "edit") {
    if (!recording || busy || !editable) return;
    const ids = action === "confirm" ? guesses.map((p) => p.id) : selected;
    if (
      action === "confirm" &&
      (!ids.length || ids.length !== recording.recognition?.matches.length)
    )
      return;
    const answer =
      action === "reject"
        ? { rejectSuggestion: true }
        : ids.length
          ? { petIds: ids }
          : { noAnimals: true };
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/v1/recordings/${recording.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...answer,
          expectedGuess: {
            version: recording.recognition?.referenceVersion ?? null,
            petIds: recording.recognition?.matches.map((m) => m.petId),
          },
        }),
      });
      if (!r.ok)
        throw Error((await r.json()).error ?? "Could not save review.");
      await onSaved();
      setPlayingId(null);
      cancelCorrection();
      focusNext();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save review.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="ai-training"
      onKeyDown={(event) => {
        if (event.key === "Escape" && correct && !busy) {
          event.preventDefault();
          returnToActions();
        }
      }}
    >
      {recording && (
        <h2>
          <Sparkles size={20} /> Review guesses
        </h2>
      )}
      {!recording && reviewId ? (
        <div className="training-empty" role="status" tabIndex={-1} ref={card}>
          <p>This guess has already been reviewed or is no longer available.</p>
          <Button
            onClick={() => {
              setReviewId(null);
            }}
          >
            Next guess
          </Button>
        </div>
      ) : !recording ? (
        <div className="training-empty" role="status" tabIndex={-1} ref={card}>
          <Check size={30} />
          <h2>No more guesses to review</h2>
          <p>
            New AI suggestions will appear here. Unidentified clips can be
            reviewed from Home or a device page.
          </p>
          {!!skipped.length && (
            <Button
              variant="outline"
              onClick={() => {
                setSkipped([]);
                focusNext();
              }}
            >
              Show skipped guesses
            </Button>
          )}
        </div>
      ) : (
        <>
          <p className="training-queue-count" role="status">
            {queue.length} {queue.length === 1 ? "guess" : "guesses"} waiting
          </p>
          <div className="training-review">
            <div
              ref={card}
              className="training-card"
              tabIndex={0}
              role="group"
              aria-label={
                editable && !correct
                  ? "AI identity guess. Left arrow to dismiss, right arrow to confirm."
                  : "Moment preview"
              }
              onKeyDown={(e) => {
                if (
                  e.target !== e.currentTarget ||
                  e.repeat ||
                  e.altKey ||
                  e.ctrlKey ||
                  e.metaKey ||
                  busy ||
                  !editable ||
                  correct
                )
                  return;
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  void save("confirm");
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  void save("reject");
                }
              }}
              onPointerDown={(e) => {
                if (
                  e.target instanceof Element &&
                  e.target.closest("video,button")
                ) {
                  pointer.current = null;
                  return;
                }
                pointer.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                if (pointer.current === null) return;
                const dx = e.clientX - pointer.current.x,
                  dy = e.clientY - pointer.current.y;
                pointer.current = null;
                if (
                  busy ||
                  !editable ||
                  correct ||
                  Math.abs(dx) < 100 ||
                  Math.abs(dx) < Math.abs(dy) * 2
                )
                  return;
                if (dx > 0) void save("confirm");
                else void save("reject");
              }}
              onPointerCancel={() => {
                pointer.current = null;
              }}
            >
              {playingId === recording.id ? (
                <video
                  key={recording.id}
                  className="training-video"
                  controls
                  aria-label="Review the full moment"
                  playsInline
                  autoPlay
                  preload="metadata"
                  src={`/api/v1/recordings/${recording.id}/media`}
                />
              ) : (
                <div className="training-still">
                  <Image
                    src={`/api/v1/recordings/${recording.id}/thumbnail`}
                    loading="eager"
                    width={960}
                    height={540}
                    unoptimized
                    draggable={false}
                    alt="Still preview of the moment"
                  />
                  <Button
                    variant="outline"
                    onClick={() => setPlayingId(recording.id)}
                  >
                    <Play size={17} /> Watch full moment
                  </Button>
                </div>
              )}
            </div>
            <div className="training-decisions">
              {!correct && (
                <>
                  <div className="training-guess" aria-live="polite">
                    <div>
                      <span>
                        <Sparkles size={16} /> AI suggests
                      </span>
                      <h3>{guesses.map((p) => p.name).join(" and ")}</h3>
                      <p>{dateTime(recording.startedAt)}</p>
                    </div>
                  </div>
                  <div
                    className="training-actions"
                    role="group"
                    aria-label="Review actions"
                  >
                    <Button
                      className="training-nope"
                      title="Dismiss this guess. Niblie can try again when reference images change."
                      variant="outline"
                      disabled={busy || !editable}
                      onClick={() => void save("reject")}
                    >
                      <ArrowLeft size={17} /> Nope
                    </Button>
                    <Button
                      className="training-yep"
                      disabled={
                        busy ||
                        !editable ||
                        !guesses.length ||
                        guesses.length !== recording.recognition?.matches.length
                      }
                      onClick={() => void save("confirm")}
                    >
                      {busy ? "Saving…" : "Yep"}
                      <ArrowRight size={17} />
                    </Button>
                    <Button
                      className="training-identify"
                      ref={identify}
                      variant="outline"
                      disabled={busy || !editable}
                      onClick={correctGuess}
                    >
                      <Pencil size={16} />
                      Tell me who’s in it
                    </Button>
                    <Button
                      className="training-skip"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setSkipped((s) => [...s, recording.id]);
                        setPlayingId(null);
                        cancelCorrection();
                        focusNext();
                      }}
                    >
                      <SkipForward size={16} /> Skip
                    </Button>
                  </div>

                  {editable && playingId !== recording.id && (
                    <p className="muted training-help">
                      Swipe the still left to dismiss or right to confirm.
                    </p>
                  )}
                  {error && (
                    <div className="inline-error" role="alert">
                      <AlertCircle size={18} />
                      {error}
                    </div>
                  )}
                </>
              )}
              {correct && (
                <section
                  ref={correction}
                  tabIndex={-1}
                  className="training-correction"
                  aria-label="Correct pets in this moment"
                >
                  <h3>Who’s in this moment?</h3>
                  <p>
                    Select everyone you see. Clear all choices if there are no
                    pets.
                  </p>
                  {error && <p role="alert">{error}</p>}
                  <div className="training-pet-choices">
                    {pets.map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(p.id)}
                          disabled={busy || !editable}
                          onChange={(e) =>
                            setSelected((ids) =>
                              e.target.checked
                                ? [...ids, p.id]
                                : ids.filter((id) => id !== p.id),
                            )
                          }
                        />
                        {p.photoFilename && (
                          <Image
                            src={`/api/v1/pets/${p.id}/photo`}
                            width={48}
                            height={48}
                            unoptimized
                            alt=""
                          />
                        )}
                        {p.name}
                      </label>
                    ))}
                  </div>
                  <div className="actions">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={returnToActions}
                    >
                      Cancel
                    </Button>
                    <Button
                      disabled={busy || !editable}
                      onClick={() => void save("edit")}
                    >
                      {busy
                        ? "Saving…"
                        : selected.length
                          ? "Save and next"
                          : "No animals — next"}
                      <ArrowRight size={16} />
                    </Button>
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
