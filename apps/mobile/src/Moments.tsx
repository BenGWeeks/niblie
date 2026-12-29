import {
  shuffled,
  watchReview,
  type Claim,
} from "../../web/src/lib/reviewer-session";
import { useTranslate } from "./language";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { compactMoments } from "../../web/src/lib/routine-moments";
import { needsTraining } from "../../web/src/lib/moment-activity";
import { StatusBar } from "expo-status-bar";
import { MomentPlayer, PlaybackMessage } from "./MomentPlayer";
import { SuggestedPets, PetChoices } from "./TrainingPets";
import { PhotoQuestion, PhotoControls, ReviewHeader } from "./ReviewControls";
import {
  frameTime,
  showSwipeAnswer,
  type StillChoice,
} from "../../web/src/lib/still-review";
import { ReviewPhoto } from "./ReviewPhoto";
import {
  trainingQueue,
  skipRequest,
  undoRequest,
  type ReviewUndo,
  trainingExpectation,
  reviewEvidence,
} from "../../web/src/lib/training-queue";
import { useSubmission } from "./resource";
import { ApiError, request, type Pet, type Recording } from "./api";
import { ZoomSurface } from "./ZoomSurface";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import type { DateFormats } from "./dates";
import { identity, reviewExpectation } from "./labels";
import { Action, ui, WebLink } from "./ui";

export function Media({
  clip,
  playing,
  onAspect,
  immersive,
  zoomed,
  backToPhoto,
  toggleZoom,
}: {
  clip: Pick<Recording, "id" | "durationSeconds">;
  playing: boolean;
  onAspect?: (aspect: number) => void;
  immersive?: boolean;
  zoomed?: boolean;
  backToPhoto?: () => void;
  toggleZoom?: () => void;
}) {
  const tr = useTranslate();

  const cookie = useMediaCookie();
  if (!playing)
    return (
      <ZoomSurface key={clip.id}>
        <AnimalPhoto
          label={tr("Moment preview")}
          path={"/api/v1/recordings/" + clip.id + "/thumbnail"}
          style={{ width: "100%", height: "100%" }}
        />
      </ZoomSurface>
    );
  if (!cookie)
    return (
      <PlaybackMessage
        backToPhoto={backToPhoto}
        message={
          cookie === ""
            ? tr("Sign in again to play this moment.")
            : tr("Opening moment…")
        }
      />
    );
  return (
    <MomentPlayer
      key={clip.id}
      clip={clip}
      cookie={cookie}
      onAspect={onAspect}
      immersive={immersive}
      zoomed={zoomed}
      backToPhoto={backToPhoto}
      toggleZoom={toggleZoom}
    />
  );
}

export function ClipPreview({
  clip,
  startPlaying = false,
  inset = 0,
}: {
  clip: Pick<Recording, "id" | "durationSeconds">;
  startPlaying?: boolean;
  inset?: number;
}) {
  const tr = useTranslate();

  const [playing, setPlaying] = useState(startPlaying);
  const [videoAspect, setVideoAspect] = useState(16 / 9);
  const [viewWidth, setViewWidth] = useState(0);
  return (
    <>
      <View
        onLayout={(e) => setViewWidth(e.nativeEvent.layout.width)}
        style={{
          alignSelf: "stretch",
          marginHorizontal: playing ? -inset : 0,
          ...(playing && viewWidth
            ? { height: viewWidth / videoAspect }
            : { aspectRatio: 16 / 9 }),
          backgroundColor: "#152e25",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: playing && inset > 0 ? 0 : 12,
          overflow: "hidden",
        }}
      >
        <Media clip={clip} playing={playing} onAspect={setVideoAspect} />
      </View>
      <Action
        title={playing ? tr("Show thumbnail") : tr("Play moment")}
        onPress={() => setPlaying(!playing)}
      />
      <WebLink
        title={tr("Open this moment on the web")}
        path={"/moments/" + clip.id}
      />
    </>
  );
}
type ReviewProps = {
  pets: Pet[];
  devices?: { id: string; name: string }[];
  formats: DateFormats;
  onSaved: () => Promise<void>;
};
type QueuePage = {
  waiting?: number;
  before?: string;
  setBefore?: (cursor: string) => void;
};
export function Moments({
  pets,
  formats,
  recordings: allClips,
  canEdit,
  devices,
  suggestions,
  waiting,
  before,
  setBefore,
  onSaved,
}: ReviewProps &
  QueuePage & {
    canEdit?: boolean;
    recordings?: Recording[];
    suggestions?: Recording[];
  }) {
  const tr = useTranslate();

  const [expanded, setExpanded] = useState(false);
  const summary = compactMoments(allClips ?? []);
  const recordings = expanded ? allClips : summary;
  const [review, setReview] = useState(false);
  const [open, setOpen] = useState<string>();
  const [limit, setLimit] = useState(12);
  const queue = suggestions?.filter(needsTraining);
  const total = waiting ?? queue?.length ?? 0;
  return (
    <>
      {queue && (
        <View style={ui.card}>
          <Text style={ui.title}>{tr("Review guesses")}</Text>
          {queue.length ? (
            <Action
              primary
              title={
                tr("Review") +
                " " +
                total +
                (total === 1 ? " suggestion" : " suggestions")
              }
              onPress={() => setReview(true)}
            />
          ) : (
            <Text style={ui.muted}>
              {tr("No suggestions waiting for review.")}
            </Text>
          )}
          {!!before && (
            <Action
              title={tr("Return to all guesses")}
              onPress={() => setBefore?.("")}
            />
          )}
          {review && (
            <ReviewQueue
              clips={queue}
              devices={devices}
              waiting={waiting}
              before={before}
              setBefore={setBefore}
              pets={pets}
              formats={formats}
              onSaved={onSaved}
              close={() => {
                setReview(false);
                setBefore?.("");
              }}
            />
          )}
        </View>
      )}
      {!!allClips && summary.length < allClips.length && (
        <Action
          title={expanded ? tr("Group routine clips") : tr("Show all clips")}
          onPress={() => setExpanded(!expanded)}
        />
      )}
      {recordings?.slice(0, limit).map((r) => {
        const { status, ids } = identity(r);
        const names = ids.map(
          (id) => pets.find((p) => p.id === id)?.name ?? tr("Unknown animal"),
        );
        return (
          <View style={ui.card} key={r.id}>
            <Text style={ui.link}>{tr(status)}</Text>
            {!!names.length && (
              <Text style={ui.title}>{names.join(" " + tr("and") + " ")}</Text>
            )}
            <Text style={ui.muted}>
              {formats.dateTime(r.startedAt)} · {r.durationSeconds}s
            </Text>
            {r.estimatedGrams != null && (
              <Text style={ui.muted}>
                <Text style={{ fontWeight: "700" }}>{tr("Beta")}</Text>
                {" · "}
                {tr("Estimated intake · ~")}
                {r.estimatedGrams} g
                {r.confidence != null
                  ? " · " + r.confidence + tr("% confidence")
                  : ""}
              </Text>
            )}
            {open === r.id && <ClipPreview clip={r} />}
            {open === r.id && canEdit && r.routineRule && r.routineMatch && (
              <KeepClip clip={r} onSaved={onSaved} />
            )}
            <Action
              title={open === r.id ? tr("Close preview") : tr("View moment")}
              onPress={() => setOpen(open === r.id ? undefined : r.id)}
            />
          </View>
        );
      })}
      {recordings && recordings.length > limit && (
        <Action
          title={tr("Show more moments")}
          onPress={() => setLimit(limit + 12)}
        />
      )}
      {allClips?.length === 0 && (
        <Text style={ui.muted}>
          {tr(
            "No moments yet. Recorded visits appear here after a recorder is connected.",
          )}
        </Text>
      )}
    </>
  );
}

function ReviewQueue({
  clips,
  waiting,
  before,
  setBefore,
  close,
  ...props
}: ReviewProps & QueuePage & { clips: Recording[]; close: () => void }) {
  const tr = useTranslate();

  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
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
      await request("/api/v1/recordings/" + undo.id, undoRequest(undo));
    } catch {
      setNotice(tr("Could not undo this review."));
    }
    try {
      await props.onSaved();
    } catch {
      setNotice(tr("Could not refresh saved moments."));
    } finally {
      setBusy(false);
    }
  }
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice || busy) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice, busy]);
  const { shown, remaining, older } = trainingQueue(clips, skipped, waiting);
  const [seed] = useState(() => Math.floor(Math.random() * 4294967296));
  const [live, setLive] = useState<{ id: string; waiting: number }>();
  const [reserved, setReserved] = useState<string[]>([]);
  const next = shuffled(
    shown,
    seed,
    (r) => !!r.recognition?.excludedPetIds?.length,
  ).find((r) => !reserved.includes(r.id));
  const clip = next;
  const activeId = clip?.id;
  useEffect(() => {
    if (!activeId) return;
    return watchReview(
      activeId,
      (path) => request<Claim>(path, { method: "POST" }),
      (answer) => {
        if (!answer.claimed) {
          setReserved((old) =>
            old.includes(activeId) ? old : [...old, activeId],
          );
        } else if (answer.waiting !== undefined)
          setLive({ id: activeId, waiting: answer.waiting });
      },
    );
  }, [activeId]);
  const count =
    waiting !== undefined &&
    !before &&
    !skipped.length &&
    live &&
    live.id === activeId
      ? live.waiting
      : remaining;
  const target = clip && reviewEvidence(clip)?.target;
  const [watching, setWatching] = useState<string>();
  const { width, height } = useWindowDimensions();
  const cardKey = clip
    ? JSON.stringify([clip.id, trainingExpectation(clip), target?.key])
    : "";
  const playing = !!clip && watching === cardKey;
  const immersive = playing && width > height;
  const [guide, setGuide] = useState({
    id: clip?.id,
    key: target?.key,
    version: 1,
  });
  return (
    <Modal
      animationType="slide"
      supportedOrientations={["portrait", "landscape"]}
      statusBarTranslucent={immersive}
      navigationBarTranslucent={immersive}
      onRequestClose={() => {
        if (playing) setWatching(undefined);
        else if (!busy) close();
      }}
    >
      <SafeAreaView
        edges={immersive ? [] : undefined}
        style={[
          ui.page,
          immersive
            ? { backgroundColor: "#000" }
            : { paddingHorizontal: 16, paddingBottom: 6 },
        ]}
      >
        <StatusBar hidden={immersive} style={immersive ? "light" : "dark"} />
        {!immersive && (
          <ReviewHeader
            remaining={count}
            skipped={!!(skipped.length || before)}
            busy={busy}
            playing={playing}
            undo={undo && !playing && !busy ? () => void reverse() : undefined}
            close={playing ? () => setWatching(undefined) : close}
            help={
              !playing && target && clip
                ? () =>
                    setGuide((old) => ({
                      id: clip.id,
                      key: target.key,
                      version: old.version + 1,
                    }))
                : undefined
            }
          />
        )}

        {clip ? (
          <ReviewCard
            key={cardKey}
            playing={playing}
            setPlaying={(value) => {
              setWatching(value ? cardKey : undefined);
              setGuide((old) => ({ ...old, key: undefined }));
              setNotice("");
            }}
            guide={
              guide.id === clip.id && guide.key === target?.key
                ? guide.version
                : 0
            }
            {...props}
            clip={clip}
            busy={busy}
            setBusy={setBusy}
            setNotice={setNotice}
            setUndo={setUndo}
            skip={() => {
              setNotice("");
              setSkipped((ids) => [...ids, clip.id]);
              if (clip.identifyAnimal) return;
              void request(
                "/api/v1/recordings/" + clip.id,
                skipRequest(clip),
              ).catch(() => undefined);
            }}
          />
        ) : (
          <>
            <Text style={ui.title}>
              {older
                ? tr("More guesses to review")
                : reserved.length
                  ? tr("Other reviewers may be working on these photos.")
                  : skipped.length || before
                    ? tr("All remaining guesses skipped")
                    : tr("No more guesses to review")}
            </Text>
            {!!older && (
              <Action
                primary
                title={
                  remaining === 1
                    ? tr("Review 1 older guess")
                    : tr("Review {0} older guesses", remaining)
                }
                onPress={() => setBefore?.(older)}
              />
            )}
            {(skipped.length > 0 || !!before || !!reserved.length) && (
              <Action
                title={
                  reserved.length
                    ? tr("Reload guesses")
                    : tr("Show skipped guesses")
                }
                onPress={() => {
                  if (reserved.length) void props.onSaved();
                  setReserved([]);
                  setSkipped([]);
                  setBefore?.("");
                }}
              />
            )}
          </>
        )}
      </SafeAreaView>
      {!immersive && !busy && !!notice && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: height < 610 ? 95 : 152,
            left: 18,
            right: 18,
            alignItems: "center",
          }}
        >
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{
              textAlign: "center",
              color: "#fff",
              backgroundColor: "#10271ff0",
              paddingHorizontal: 16,
              paddingVertical: 9,
              fontSize: 14,
              fontWeight: "600",
              borderRadius: 15,
              overflow: "hidden",
            }}
          >
            {notice}
          </Text>
        </View>
      )}
    </Modal>
  );
}
function ReviewCard({
  playing,
  setPlaying,
  guide,
  clip,
  pets,
  devices,
  formats,
  onSaved,
  busy,
  setBusy,
  skip,
  setNotice,
  setUndo,
}: ReviewProps & {
  setUndo: (value: ReviewUndo | undefined) => void;
  setNotice: (message: string) => void;
  playing: boolean;
  setPlaying: (value: boolean) => void;
  guide: number;
  clip: Recording;
  busy: boolean;
  setBusy: (value: boolean) => void;
  skip: () => void;
}) {
  const tr = useTranslate();

  const { width, height, fontScale } = useWindowDimensions();
  const [ready, setReady] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [videoAspect, setVideoAspect] = useState(4 / 3);
  const [editing, setEditing] = useState(false),
    [error, setError] = useState("");
  const { expectedGuess } = trainingExpectation(clip);
  const evidence = reviewEvidence(clip, tr);
  const source = devices?.find((d) => d.id === clip.deviceId)?.name;
  const target = evidence?.target;
  const ids = target ? [target.petId] : expectedGuess.petIds;
  const known = pets.filter((p) => ids.includes(p.id));
  const confirmable = !!known.length && known.length === ids.length;

  const saving = useRef(false);
  async function save(
    action: "confirm" | "reject" | "edit",
    selected: string[] = [],
  ) {
    if (
      saving.current ||
      busy ||
      !expectedGuess ||
      (target && (!ready || playing)) ||
      (action === "confirm" && !confirmable)
    )
      return;
    const choice = target
      ? {
          still: {
            target: target.key,
            petId:
              action === "reject"
                ? null
                : action === "edit"
                  ? selected[0]
                  : target.petId,
          },
        }
      : action === "reject"
        ? {
            rejectSuggestion: true,
            ...(ids.length === 1 ? { tryAnother: true } : {}),
          }
        : action === "confirm"
          ? { petIds: ids }
          : selected.length
            ? { petIds: selected }
            : { noAnimals: true };
    saving.current = true;
    setUndo(undefined);
    setNotice("");
    setBusy(true);
    setError("");
    try {
      const [result] = await Promise.all([
        saveLabels(clip, choice),
        target && action !== "edit" ? showSwipeAnswer() : undefined,
      ]);
      if (result.undo) setUndo({ id: clip.id, token: result.undo });
      if (result.retry)
        setNotice(tr("Niblie will look for another match for that photo."));
      else if (target && expectedGuess.petIds.length > 1)
        setNotice(tr("Another animal in the same clip."));
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setNotice(
          tr(
            "This moment changed. Your choice wasn’t saved. Check the refreshed queue before deciding.",
          ),
        );
        setEditing(false);
        await onSaved();
      } else
        setError(
          e instanceof Error ? e.message : tr("Couldn’t save the review."),
        );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const immersive = playing && width > height;
  const wide = !playing && width > height && width > 580;
  function watchClip() {
    setZoomed(false);
    setPlaying(true);
  }
  const controls = (
    <View style={{ gap: 10 }}>
      {playing ? (
        <Text style={ui.muted}>
          {target
            ? tr(
                "Watch for context. Return to the photo to identify the animal.",
              )
            : tr("Watch the full clip before labelling this moment.")}
        </Text>
      ) : editing ? (
        <PetChoices
          still={!!target}
          pets={pets}
          initial={target ? [] : known.map((p) => p.id)}
          busy={busy}
          onSave={(values) => void save("edit", values)}
          cancel={() => {
            setEditing(false);
            setError("");
          }}
        />
      ) : target ? (
        <PhotoControls
          invalid={!ready}
          busy={busy}
          duration={clip.durationSeconds}
          skip={skip}
          play={watchClip}
          correct={() => {
            setEditing(true);
            setError("");
          }}
        />
      ) : (
        <>
          {clip.identifyAnimal ? (
            <Text style={ui.title}>{tr("Which animal is this?")}</Text>
          ) : (
            <SuggestedPets pets={known} retry={evidence?.retry} />
          )}
          <Text style={ui.muted}>
            {clip.identifyAnimal
              ? tr("Watch the full clip before labelling this moment.")
              : tr(
                  "There’s no saved close-up for this older guess. Check the clip to label the whole moment.",
                )}
          </Text>
          <Action
            title={tr("Watch the clip ·") + " " + clip.durationSeconds + "s"}
            disabled={busy}
            onPress={watchClip}
          />
          <Action
            title={tr("Label the whole moment")}
            disabled={busy}
            onPress={() => setEditing(true)}
          />
          {!clip.identifyAnimal && (
            <Action
              title={tr("Dismiss suggestion")}
              disabled={busy}
              onPress={() => void save("reject")}
            />
          )}
          <Action title={tr("Skip")} disabled={busy} onPress={skip} />
        </>
      )}
      {!!error && (
        <>
          <Text style={ui.error} accessibilityRole="alert">
            {error}
          </Text>
          <Action
            title={tr("Reload guesses")}
            disabled={busy}
            onPress={() => void onSaved()}
          />
        </>
      )}
    </View>
  );
  const question =
    target && !immersive && !editing && known[0] ? (
      <PhotoQuestion
        compact={height < 735 || wide}
        pet={known[0]}
        retry={evidence.retry}
        details={[
          wide
            ? [formats.dateTime(clip.startedAt), source]
                .filter(Boolean)
                .join(" · ")
            : null,
          evidence.score,
          evidence.detection,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
    ) : null;
  // Let large text wrap with the scrollable controls so it can't move the
  // photo between cards or push the controls off the bottom of the screen.
  const scrollQuestion = wide || fontScale > 1.24 || (playing && height < 610);
  const needsScroll =
    !!error || playing || editing || !target || scrollQuestion || height < 610;
  return (
    <View
      style={{
        flex: 1,
        flexDirection: wide ? "row" : "column",
        gap: wide ? 14 : 0,
      }}
    >
      {!scrollQuestion && question}
      {!wide && !immersive && !editing && (
        <Text
          numberOfLines={1}
          style={{ fontSize: 13, color: "#50665a", paddingBottom: 8 }}
        >
          {[formats.dateTime(clip.startedAt), source]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      )}
      {/* Keep the still mounted while its clip plays, including full-frame mode. */}
      {target && (
        <View
          style={{
            display: playing ? "none" : "flex",
            alignSelf: wide ? "center" : "stretch",
            marginHorizontal: wide ? 0 : -16,
            ...(wide
              ? { width: "50%", height: "100%", borderRadius: 15 }
              : {
                  ...(needsScroll ? { height: height * 0.36 } : { flex: 1 }),
                  minHeight: 145,
                  flexShrink: 1,
                }),
            overflow: "hidden",
          }}
          pointerEvents={playing ? "none" : "auto"}
        >
          <ReviewPhoto
            id={clip.id}
            target={target.key}
            box={target.preview.box}
            guide={editing || playing ? 0 : guide}
            at={frameTime(target.preview, clip.durationSeconds)}
            onReady={setReady}
            play={watchClip}
            locked={playing || busy || editing || !confirmable}
            save={save}
            reload={() => void onSaved()}
          />
        </View>
      )}
      {(playing || !target) && (
        <View
          style={{
            ...(immersive
              ? { flex: 1 }
              : wide
                ? {
                    width: "50%" as const,
                    borderRadius: 15,
                    height: "100%" as const,
                  }
                : {
                    height: playing
                      ? Math.min(
                          Math.max(150, height - (target ? 380 : 220)),
                          Math.ceil(
                            (width / videoAspect) * (zoomed ? 1.65 : 1),
                          ),
                        )
                      : Math.min(height * 0.38, (width * 9) / 16),
                  }),
            marginHorizontal: wide || immersive ? 0 : -16,
            backgroundColor: "black",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <Media
            clip={clip}
            playing={playing}
            immersive={immersive}
            zoomed={zoomed}
            backToPhoto={() => {
              setZoomed(false);
              setPlaying(false);
            }}
            toggleZoom={() => setZoomed((v) => !v)}
            onAspect={setVideoAspect}
          />
        </View>
      )}
      {immersive ? null : needsScroll ? (
        <ScrollView
          key={editing ? "labels" : playing ? "watch" : "guess"}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
        >
          {scrollQuestion && question}
          {controls}
          {(!target || playing) && (
            <>
              <WebLink
                path={"/moments/" + clip.id}
                title={tr("Open this moment on the web")}
              />
            </>
          )}
        </ScrollView>
      ) : (
        controls
      )}
    </View>
  );
}

async function saveLabels(
  clip: Recording,
  choice:
    | { petIds: string[] }
    | { still: StillChoice }
    | { noAnimals: boolean }
    | { rejectSuggestion: boolean; tryAnother?: boolean },
) {
  const result = await request<{
    saved: boolean;
    undo?: string;
    retry?: boolean;
  }>("/api/v1/recordings/" + clip.id, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...choice,
      ...("still" in choice
        ? trainingExpectation(clip)
        : reviewExpectation(clip)),
    }),
  });
  if (!result.saved) throw Error("The review wasn’t saved. Try again.");
  return result;
}

export function MomentCorrection({
  clip,
  pets,
  onSaved,
}: {
  clip: Recording;
  pets: Pet[];
  onSaved: () => Promise<void>;
}) {
  const tr = useTranslate();

  // Freeze the snapshot the reviewer saw. Never apply a pending choice to new labels.
  const [editing, setEditing] = useState<Recording | null>(null);
  const [error, setError] = useState("");
  const { busy, begin, finish } = useSubmission();
  async function save(ids: string[]) {
    if (!editing || !begin()) return;
    setError("");
    try {
      await saveLabels(
        editing,
        ids.length ? { petIds: ids } : { noAnimals: true },
      );
      setEditing(null);
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setEditing(null);
        Alert.alert(
          tr("This moment changed"),
          tr(
            "Your choice wasn’t saved. Refresh the list to see the latest labels.",
          ),
          [{ text: tr("Refresh"), onPress: () => void onSaved() }],
          { cancelable: false },
        );
      } else
        setError(e instanceof Error ? e.message : tr("Couldn’t save labels."));
    } finally {
      finish();
    }
  }
  return (
    <View style={ui.stack}>
      {!!error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      {editing?.id === clip.id ? (
        <PetChoices
          pets={pets}
          initial={identity(editing).ids}
          busy={busy}
          onSave={(ids) => void save(ids)}
          cancel={() => {
            setEditing(null);
            setError("");
          }}
        />
      ) : (
        <Action
          title={tr("Edit labels")}
          disabled={busy}
          onPress={() => {
            setError("");
            setEditing(clip);
          }}
        />
      )}
    </View>
  );
}

export function KeepClip({
  clip,
  onSaved,
}: {
  clip: Recording;
  onSaved: () => Promise<void>;
}) {
  const tr = useTranslate();
  const [busy, setBusy] = useState(false);
  async function keep() {
    setBusy(true);
    try {
      await request("/api/v1/recordings/" + encodeURIComponent(clip.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keep: true }),
      });
      await onSaved();
    } catch {
      Alert.alert(tr("Could not keep this clip."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Action
      title={tr("Keep for normal retention")}
      disabled={busy}
      onPress={() => void keep()}
    />
  );
}
