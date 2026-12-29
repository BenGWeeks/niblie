"use client";
import { shuffled, watchReview, type Claim } from "@/lib/reviewer-session";
import { useTranslate } from "@/components/language";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Hand,
  ImageIcon,
  Check,
  Pencil,
  Play,
  SkipForward,
  Undo2,
  Sparkles,
} from "lucide-react";
import {
  reviewEvidence,
  reviewExpectation,
  skipRequest,
  undoRequest,
  type ReviewUndo,
  trainingExpectation,
  trainingQueue,
} from "@/lib/training-queue";
import {
  frameTime,
  reviewLayout,
  swipeDecision,
  swipeProgress,
  showSwipeAnswer,
  swipeHintIdleMs,
  swipeExitMs,
} from "@/lib/still-review";
import { momentAnimalIds, type Pet, type Recording } from "@/lib/types";
import { Button } from "./ui/button";
import { useDates } from "./date-preferences";
function PetAvatar({ pet }: { pet: Pet }) {
  const [failed, setFailed] = useState(false);
  return pet.photoFilename && !failed ? (
    <Image
      src={`/api/v1/pets/${pet.id}/photo`}
      width={48}
      height={48}
      unoptimized
      alt=""
      className="training-avatar"
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      aria-hidden="true"
      className="training-avatar"
      data-initial={Array.from(pet.name)[0]?.toUpperCase()}
    />
  );
}
export function AITraining({
  recordings,
  devices,
  waiting,
  before,
  setBefore,
  pets,
  editable,
  onSaved,
}: {
  recordings: Recording[];
  devices?: { id: string; name: string }[];
  waiting?: number;
  before: string;
  setBefore: (cursor: string) => void;
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const tr = useTranslate();

  const [snapshot, setSnapshot] = useState<Recording | null>(null);
  const reviewId = snapshot?.id;
  const [undo, setUndo] = useState<ReviewUndo>();
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(() => setUndo(undefined), 6000);
    return () => clearTimeout(timeout);
  }, [undo]);
  async function reverse() {
    if (!undo || busy) return;
    setBusy(true);
    setNotice("");
    setUndo(undefined);
    try {
      const response = await fetch(
        "/api/v1/recordings/" + undo.id,
        undoRequest(undo),
      );
      if (!response.ok) throw Error();
      cancelCorrection();
      setPlayingId(null);
    } catch {
      setNotice(tr("Could not undo this review."));
    }
    try {
      await onSaved();
    } catch {
      setNotice(tr("Could not refresh saved moments."));
    } finally {
      setBusy(false);
    }
  }
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [sceneId, setSceneId] = useState<string>();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pointer = useRef<{
      x: number;
      y: number;
      key: string;
      id: number;
      width: number;
      moved: boolean;
    } | null>(null),
    { dateTime } = useDates();
  const {
    shown: queue,
    remaining,
    older,
  } = trainingQueue(recordings, skipped, waiting);
  const [seed] = useState(() => Math.floor(Math.random() * 4294967296));
  const [live, setLive] = useState<{ id: string; waiting: number }>();
  const [reserved, setReserved] = useState<string[]>([]);
  const next = shuffled(
    queue,
    seed,
    (r) => !!r.recognition?.excludedPetIds?.length,
  ).find((r) => !reserved.includes(r.id));
  const recording = snapshot
    ? queue.some((r) => r.id === snapshot.id)
      ? snapshot
      : undefined
    : next;
  const activeId = editable ? recording?.id : undefined;
  useEffect(() => {
    if (!activeId) return;
    return watchReview(
      activeId,
      async (path) => {
        const response = await fetch(path, { method: "POST" });
        if (!response.ok) throw Error("Reservation unavailable");
        return (await response.json()) as Claim;
      },
      (answer) => {
        if (!answer.claimed) {
          setReserved((old) =>
            old.includes(activeId) ? old : [...old, activeId],
          );
          if (!snapshot) setPlayingId(null);
        } else if (answer.waiting !== undefined)
          setLive({ id: activeId, waiting: answer.waiting });
      },
    );
  }, [activeId, snapshot]);
  const count =
    waiting !== undefined &&
    !before &&
    !skipped.length &&
    live &&
    live.id === activeId
      ? live.waiting
      : remaining;
  const evidence = recording ? reviewEvidence(recording, tr) : undefined;
  const target = evidence?.target;
  const scene = sceneId === recording?.id;
  const viewing = !!recording && playingId === recording.id;
  const imageKey = JSON.stringify([recording?.id, target?.key, target?.petId]);
  const [loaded, setLoaded] = useState(""),
    [failed, setFailed] = useState("");
  const [help, setHelp] = useState({ for: imageKey, mode: "intro" });
  const [aspect, setAspect] = useState(0);
  const layout =
    target && loaded === imageKey
      ? reviewLayout(target.preview.box, aspect, scene)
      : undefined;
  const ready = !!layout && !viewing && failed !== imageKey;
  const guesses = recording
    ? pets.filter((p) =>
        target
          ? p.id === target.petId
          : momentAnimalIds(recording).includes(p.id),
      )
    : [];
  const expectedPets = target ? 1 : recording?.recognition?.matches.length;
  const [dragging, setDragging] = useState(false);
  const source = devices?.find(
    (device) => device.id === recording?.deviceId,
  )?.name;
  const hint = help.for === imageKey ? help.mode : "";
  useEffect(() => {
    if (!editable || !ready || busy || snapshot || dragging || hint) return;
    const timer = setTimeout(
      () => setHelp({ for: imageKey, mode: "intro" }),
      swipeHintIdleMs,
    );
    return () => clearTimeout(timer);
  }, [editable, ready, busy, snapshot, dragging, hint, imageKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  function clearSwipe() {
    setDragging(false);
    pointer.current = null;
    if (card.current) {
      card.current.style.removeProperty("--drag");
      delete card.current.dataset.answer;
      delete card.current.dataset.committing;
      card.current.style.removeProperty("--fade");
    }
  }
  function drag(element: HTMLDivElement, value: number) {
    element.style.setProperty("--drag", value * 100 + "%");
    element.style.setProperty("--fade", String(1 - Math.abs(value)));
    element.dataset.answer = value > 0 ? "Yes" : value < 0 ? "No" : "";
  }
  function toggleClip() {
    if (!recording || busy) return;
    clearSwipe();
    // Touching the photo can remove the previously focused zoom control.
    // Keep Escape and keyboard navigation inside the current review card.
    card.current?.focus({ preventScroll: true });
    setPlayingId(viewing ? null : recording.id);
    setHelp({ for: "", mode: "" });
    setNotice("");
  }
  function cancelCorrection() {
    setSnapshot(null);
    setError("");
  }
  const correct = !!snapshot;
  const correction = useRef<HTMLElement>(null);
  const identify = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  function correctGuess() {
    if (!recording) return;
    clearSwipe();
    setHelp({ for: "", mode: "" });
    setSnapshot(recording);
    setSelected(target ? [] : guesses.map((p) => p.id));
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
    if (!recording || busy || !editable || (target && !ready)) return;
    const ids = action === "confirm" ? guesses.map((p) => p.id) : selected;
    if (action === "confirm" && (!ids.length || ids.length !== expectedPets))
      return;
    if (target && action === "edit" && ids.length !== 1) return;
    const answer = target
      ? {
          still: {
            target: target.key,
            petId: action === "reject" ? null : ids[0],
          },
        }
      : action === "reject"
        ? {
            rejectSuggestion: true,
            ...(recording.recognition?.matches.length === 1
              ? { tryAnother: true }
              : {}),
          }
        : ids.length
          ? { petIds: ids }
          : { noAnimals: true };
    setBusy(true);
    const respond = target && action !== "edit";
    if (respond && card.current) {
      card.current.dataset.committing = "true";
      card.current.style.setProperty("--exit", swipeExitMs + "ms");
      drag(card.current, action === "confirm" ? 1 : -1);
    }
    setUndo(undefined);
    setNotice("");
    setError("");
    try {
      const [r] = await Promise.all([
        fetch(`/api/v1/recordings/${recording.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...answer,
            ...(target
              ? trainingExpectation(recording)
              : reviewExpectation(recording)),
          }),
        }),
        respond ? showSwipeAnswer() : undefined,
      ]);
      if (r.status === 409 || r.status === 404) {
        await onSaved();
        setPlayingId(null);
        cancelCorrection();
        setNotice(
          tr(
            "This moment changed. Your choice wasn’t saved. Check the refreshed queue before deciding.",
          ),
        );
        focusNext();
        return;
      }
      if (!r.ok)
        throw Error((await r.json()).error ?? tr("Could not save review."));
      const result = await r.json();
      await onSaved();
      if (result.undo) setUndo({ id: recording.id, token: result.undo });
      if (result.retry)
        setNotice(tr("Niblie will look for another match for that photo."));
      else if (target && (recording.recognition?.matches.length ?? 0) > 1)
        setNotice(tr("Another animal in the same clip."));
      setSceneId(undefined);
      setPlayingId(null);
      cancelCorrection();
      focusNext();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not save review."));
    } finally {
      clearSwipe();
      setBusy(false);
    }
  }
  return (
    <div
      className="ai-training"
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          viewing &&
          !busy &&
          !document.fullscreenElement
        ) {
          event.preventDefault();
          toggleClip();
          focusNext();
        } else if (event.key === "Escape" && correct && !busy) {
          event.preventDefault();
          returnToActions();
        }
      }}
    >
      {!recording && undo && !busy && !viewing && !correct && (
        <button
          type="button"
          className="review-notice review-undo"
          onClick={() => void reverse()}
        >
          {tr("Undo")}
        </button>
      )}
      {notice && (
        <p className="review-notice" role="alert">
          {notice}
        </p>
      )}
      {recording && (
        <h2>
          <span className="review-symbol">
            <Sparkles size={20} />
            {undo && !busy && !viewing && !correct && (
              <button
                className="undo-vote"
                type="button"
                aria-label={tr("Undo")}
                title={tr("Undo")}
                onClick={() => void reverse()}
              >
                <Undo2 size={19} />
              </button>
            )}
          </span>{" "}
          {tr("Review guesses")}
        </h2>
      )}
      {!recording && reviewId ? (
        <div className="training-empty" role="status" tabIndex={-1} ref={card}>
          <p>
            {tr(
              "This guess has already been reviewed or is no longer available.",
            )}
          </p>
          <Button
            onClick={() => {
              setSnapshot(null);
            }}
          >
            {tr("Next guess")}
          </Button>
        </div>
      ) : !recording ? (
        <div className="training-empty" role="status" tabIndex={-1} ref={card}>
          <Check size={30} />
          <h2>
            {older
              ? tr("More guesses to review")
              : reserved.length
                ? tr("Other reviewers may be working on these photos.")
                : before || skipped.length
                  ? tr("All remaining guesses skipped")
                  : tr("No more guesses to review")}
          </h2>
          {older && (
            <Button onClick={() => setBefore(older)}>
              {remaining === 1
                ? tr("Review 1 older guess")
                : tr("Review {0} older guesses", remaining)}
            </Button>
          )}
          {!before && !reserved.length && !skipped.length && (
            <p>
              {tr(
                "New AI suggestions will appear here. Unidentified clips can be reviewed from Home or a device page.",
              )}
            </p>
          )}
          {(!!before || !!skipped.length || !!reserved.length) && (
            <Button
              variant="outline"
              onClick={() => {
                if (reserved.length) void onSaved();
                setReserved([]);
                setSkipped([]);
                setBefore("");
                focusNext();
              }}
            >
              {reserved.length
                ? tr("Reload guesses")
                : tr("Show skipped guesses")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <p className="training-queue-count" role="status">
            {count} {count === 1 ? tr("guess") : tr("guesses")}{" "}
            {skipped.length || before
              ? tr("left this session. Skipped clips remain in Moments.")
              : tr("waiting")}
          </p>
          <div className="training-review" data-target={!!target}>
            <div
              ref={card}
              className="training-card"
              data-yes={tr("Yes")}
              data-no={tr("No")}
              style={
                layout && !viewing
                  ? { maxWidth: "calc(64dvh * " + layout.aspect + ")" }
                  : undefined
              }
              tabIndex={0}
              role="group"
              aria-label={
                editable && !correct && ready
                  ? tr(
                      "Review this photo. Left arrow for no, right arrow for yes.",
                    )
                  : tr("Moment preview")
              }
              onKeyDown={(e) => {
                if (
                  !ready ||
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
                if (e.button > 0 || (!e.isPrimary && e.isTrusted)) {
                  if (pointer.current) clearSwipe();
                  return;
                }
                if (
                  !ready ||
                  !editable ||
                  busy ||
                  correct ||
                  (e.target instanceof Element &&
                    e.target.closest("video,button"))
                )
                  return;
                if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
                pointer.current = {
                  x: e.clientX,
                  y: e.clientY,
                  id: e.pointerId,
                  key: imageKey,
                  width: e.currentTarget.clientWidth,
                  moved: false,
                };
                setDragging(true);
                setHelp({ for: "", mode: "" });
              }}
              onPointerMove={(e) => {
                const p = pointer.current;
                if (!p || p.id !== e.pointerId) return;
                if (
                  p.key !== imageKey ||
                  p.width !== e.currentTarget.clientWidth
                )
                  return clearSwipe();
                const dx = e.clientX - p.x,
                  dy = e.clientY - p.y;
                if (Math.max(Math.abs(dx), Math.abs(dy)) > 8) p.moved = true;
                drag(e.currentTarget, swipeProgress(dx, dy, p.width));
              }}
              onPointerUp={(e) => {
                const p = pointer.current;
                if (!p || p.id !== e.pointerId) return;
                pointer.current = null;
                setDragging(false);
                if (
                  p.key !== imageKey ||
                  p.width !== e.currentTarget.clientWidth ||
                  !ready ||
                  busy ||
                  !editable ||
                  correct
                )
                  return clearSwipe();
                const dx = e.clientX - p.x,
                  dy = e.clientY - p.y;
                const decision = swipeDecision(dx, dy, p.width);
                if (decision && (decision === "reject" || guesses.length === 1))
                  return void save(decision);
                clearSwipe();
                if (!p.moved && Math.max(Math.abs(dx), Math.abs(dy)) <= 8)
                  toggleClip();
              }}
              onPointerCancel={() => {
                if (pointer.current) clearSwipe();
              }}
              onLostPointerCapture={() => {
                if (pointer.current) clearSwipe();
              }}
            >
              {viewing && (
                <video
                  key={recording.id}
                  className="training-video"
                  controls
                  aria-label={tr("Review the full moment")}
                  playsInline
                  autoPlay
                  preload="metadata"
                  src={`/api/v1/recordings/${recording.id}/media`}
                />
              )}
              <div
                className="training-still"
                hidden={viewing}
                data-closeup={!!target && !scene}
                style={
                  viewing
                    ? { display: "none" }
                    : layout
                      ? { aspectRatio: layout.aspect }
                      : undefined
                }
              >
                <Image
                  key={imageKey}
                  src={`/api/v1/recordings/${recording.id}/thumbnail${target ? "?review=scene&overlay=client&target=" + encodeURIComponent(target.key) : ""}`}
                  loading="eager"
                  width={960}
                  height={540}
                  unoptimized
                  draggable={false}
                  style={
                    layout
                      ? {
                          position: "absolute",
                          ...layout.photo,
                          objectFit: "fill",
                        }
                      : undefined
                  }
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    const ratio = naturalWidth / naturalHeight;
                    if (
                      target &&
                      !reviewLayout(target.preview.box, ratio, scene)
                    ) {
                      setFailed(imageKey);
                      setLoaded("");
                      return;
                    }
                    setAspect(ratio);
                    setLoaded(imageKey);
                    setFailed("");
                  }}
                  onError={() => setFailed(imageKey)}
                  alt={
                    target
                      ? tr("Selected animal in this photo")
                      : tr("Moment preview")
                  }
                />
                {target && (
                  <>
                    {layout && (
                      <span
                        aria-hidden="true"
                        className="training-outline"
                        style={layout.outline}
                      />
                    )}
                    <span className="still-time">
                      <ImageIcon size={15} /> {tr("Still ·")}{" "}
                      {frameTime(target.preview, recording.durationSeconds)}
                    </span>
                    {layout?.canZoom && (
                      <Button
                        variant="outline"
                        className="training-zoom"
                        disabled={busy}
                        onClick={() => {
                          setHelp({ for: "", mode: "" });
                          setSceneId(scene ? undefined : recording.id);
                        }}
                      >
                        {scene ? tr("Close-up") : tr("Full frame")}
                      </Button>
                    )}
                    {editable && !correct && ready && (
                      <div
                        key={imageKey}
                        data-hint={dragging ? "" : hint}
                        onAnimationEnd={(e) => {
                          if (
                            e.animationName === "guide-fade" &&
                            hint === "intro"
                          )
                            setHelp({ for: "", mode: "" });
                        }}
                        className="training-gesture"
                      >
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={tr("No, reject this photo suggestion")}
                          onClick={() => void save("reject")}
                        >
                          <ArrowLeft /> {tr("No")}
                        </button>
                        <i />
                        <Hand size={35} aria-hidden />
                        <i />
                        <button
                          type="button"
                          disabled={busy || guesses.length !== 1}
                          aria-label={tr(
                            "Yes, confirm this animal in the photo",
                          )}
                          onClick={() => void save("confirm")}
                        >
                          {tr("Yes")} <ArrowRight />
                        </button>
                        <strong>{tr("Swipe the photo to answer")}</strong>
                      </div>
                    )}
                    {failed === imageKey && (
                      <p role="alert" className="training-missing">
                        {tr(
                          "This photo couldn’t be loaded. Skip it or reload the page.",
                        )}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="training-decisions">
              {!correct && (
                <>
                  <div className="training-guess" aria-live="polite">
                    <div>
                      <span>
                        <Sparkles size={16} />{" "}
                        {recording.identifyAnimal
                          ? tr("Which animal is this?")
                          : evidence?.retry
                            ? tr("Another suggestion")
                            : tr("AI suggests")}
                      </span>
                      {guesses.map((p) => (
                        <h3 key={p.id}>
                          <PetAvatar pet={p} />
                          {target ? tr("Is this") + " " + p.name + "?" : p.name}
                        </h3>
                      ))}
                      {target ? (
                        <p>{tr("Just the outlined pet in this photo.")}</p>
                      ) : (
                        <p>
                          {tr(
                            "There’s no saved close-up. Check the whole clip before labelling it.",
                          )}
                        </p>
                      )}
                      {guesses.length !== expectedPets && (
                        <p role="alert">
                          {tr(
                            "A suggested pet is unavailable. Check the labels before saving.",
                          )}
                        </p>
                      )}
                      <p>
                        {source && <>{source} · </>}
                        {dateTime(recording.startedAt)} ·{" "}
                        {recording.durationSeconds}s
                      </p>
                      {!!evidence?.score && (
                        <p className="training-match">
                          {[evidence.score, evidence.detection]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="training-context">
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={toggleClip}
                    >
                      {viewing ? (
                        tr("Back to photo")
                      ) : (
                        <>
                          <Play size={17} /> {tr("Watch the clip ·")}{" "}
                          {recording.durationSeconds}s
                        </>
                      )}
                    </Button>
                    {!!target && editable && !viewing && (
                      <Button
                        className="show-training-guide"
                        variant="outline"
                        aria-label={tr("Show swipe guide")}
                        disabled={busy}
                        onClick={() =>
                          setHelp({
                            for: imageKey,
                            mode:
                              help.for === imageKey && help.mode === "show"
                                ? ""
                                : "show",
                          })
                        }
                      >
                        <CircleHelp size={20} />
                      </Button>
                    )}
                  </div>
                  {target && (
                    <p className="training-help">
                      {viewing
                        ? tr(
                            "The clip is for context. Return to the still to answer.",
                          )
                        : tr("Other pets may appear in the video.")}
                    </p>
                  )}
                  <div
                    className="training-actions"
                    role="group"
                    aria-label={tr("Review actions")}
                  >
                    {!target && !recording.identifyAnimal && (
                      <Button
                        className="training-nope"
                        title={tr(
                          "Dismiss this guess. Niblie can try again when reference images change.",
                        )}
                        variant="outline"
                        disabled={busy || !editable}
                        onClick={() => void save("reject")}
                      >
                        {tr("Dismiss")}
                      </Button>
                    )}
                    <Button
                      className="training-skip"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setNotice("");
                        setSkipped((s) => [...s, recording.id]);
                        // Keep the session skip even if an older gateway cannot reprocess it.
                        if (editable && !recording.identifyAnimal)
                          void fetch(
                            "/api/v1/recordings/" + recording.id,
                            skipRequest(recording),
                          ).catch(() => undefined);
                        setPlayingId(null);
                        cancelCorrection();
                        focusNext();
                      }}
                    >
                      <SkipForward size={16} /> {tr("Skip")}
                    </Button>

                    <Button
                      className="training-identify"
                      ref={identify}
                      variant="outline"
                      disabled={busy || !editable || (!!target && !ready)}
                      onClick={correctGuess}
                    >
                      <Pencil size={16} />
                      {target
                        ? tr("Different pet")
                        : tr("Label the whole moment")}
                    </Button>
                  </div>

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
                  aria-label={
                    target
                      ? tr("Correct this photo")
                      : tr("Correct pets in this moment")
                  }
                >
                  <h3>
                    {target
                      ? tr("Which pet is this?")
                      : tr("Who’s in this moment?")}
                  </h3>
                  <p>
                    {target
                      ? tr("Choose the animal shown in the photo only.")
                      : tr(
                          "Select everyone you see. Clear all choices if there are no pets.",
                        )}
                  </p>
                  {error && <p role="alert">{error}</p>}
                  <div className="training-pet-choices">
                    {pets.map((p) => (
                      <label key={p.id}>
                        <input
                          type={target ? "radio" : "checkbox"}
                          name="chosen-pets"
                          checked={selected.includes(p.id)}
                          disabled={busy || !editable}
                          onChange={(e) =>
                            setSelected((ids) =>
                              target
                                ? [p.id]
                                : e.target.checked
                                  ? [...ids, p.id]
                                  : ids.filter((id) => id !== p.id),
                            )
                          }
                        />
                        <PetAvatar pet={p} />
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
                      {tr("Cancel")}
                    </Button>
                    <Button
                      disabled={
                        busy ||
                        !editable ||
                        (!!target && (!ready || selected.length !== 1))
                      }
                      onClick={() => void save("edit")}
                    >
                      {busy
                        ? tr("Saving…")
                        : selected.length
                          ? tr("Save and next")
                          : tr("No animals — next")}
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
