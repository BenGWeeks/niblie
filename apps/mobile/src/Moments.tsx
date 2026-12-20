import { useRef, useState } from "react";
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { StatusBar } from "expo-status-bar";
import { MomentPlayer } from "./MomentPlayer";
import { SuggestedPets, PetChoices, ReviewActions } from "./TrainingPets";
import { trainingQueue } from "../../web/src/lib/training-queue";
import { useSubmission } from "./resource";
import { ApiError, request, type Pet, type Recording } from "./api";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import type { DateFormats } from "./dates";
import { identity, reviewExpectation, swipeDecision } from "./labels";
import { Action, ui, WebLink } from "./ui";

export function Media({
  clip,
  playing,
}: {
  clip: Recording;
  playing: boolean;
}) {
  const cookie = useMediaCookie();
  if (!playing)
    return (
      <AnimalPhoto
        label="Moment preview"
        path={"/api/v1/recordings/" + clip.id + "/thumbnail"}
        style={{ width: "100%", height: "100%" }}
      />
    );
  if (!cookie)
    return (
      <Text style={{ color: "white" }}>
        {cookie === ""
          ? "Sign in again to play this moment."
          : "Opening moment…"}
      </Text>
    );
  return <MomentPlayer key={clip.id} clip={clip} cookie={cookie} />;
}

export function ClipPreview({
  clip,
  startPlaying = false,
}: {
  clip: Recording;
  startPlaying?: boolean;
}) {
  const [playing, setPlaying] = useState(startPlaying);
  return (
    <>
      <View
        style={{
          width: "100%",
          aspectRatio: 16 / 9,
          backgroundColor: "#152e25",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        <Media clip={clip} playing={playing} />
      </View>
      <Action
        title={playing ? "Show thumbnail" : "Play moment"}
        onPress={() => setPlaying(!playing)}
      />
      <WebLink
        title="Open this moment on the web"
        path={"/moments/" + clip.id}
      />
    </>
  );
}
type ReviewProps = {
  pets: Pet[];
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
  recordings,
  suggestions,
  waiting,
  before,
  setBefore,
  onSaved,
}: ReviewProps &
  QueuePage & { recordings?: Recording[]; suggestions?: Recording[] }) {
  const [review, setReview] = useState(false);
  const [open, setOpen] = useState<string>();
  const [limit, setLimit] = useState(12);
  const queue = suggestions?.filter((r) => identity(r).expectedGuess);
  const total = waiting ?? queue?.length ?? 0;
  return (
    <>
      {queue && (
        <View style={ui.card}>
          <Text style={ui.title}>Review guesses</Text>
          {queue.length ? (
            <Action
              primary
              title={
                "Review " +
                total +
                (total === 1 ? " suggestion" : " suggestions")
              }
              onPress={() => setReview(true)}
            />
          ) : (
            <Text style={ui.muted}>No suggestions waiting for review.</Text>
          )}
          {!!before && (
            <Action
              title="Return to all guesses"
              onPress={() => setBefore?.("")}
            />
          )}
          {review && (
            <ReviewQueue
              clips={queue}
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
      {recordings?.slice(0, limit).map((r) => {
        const { status, ids } = identity(r);
        const names = ids.map(
          (id) => pets.find((p) => p.id === id)?.name ?? "Unknown animal",
        );
        return (
          <View style={ui.card} key={r.id}>
            <Text style={ui.link}>{status}</Text>
            {!!names.length && (
              <Text style={ui.title}>{names.join(" and ")}</Text>
            )}
            <Text style={ui.muted}>
              {formats.dateTime(r.startedAt)} · {r.durationSeconds}s
            </Text>
            {r.estimatedGrams != null && (
              <Text style={ui.muted}>
                Estimated intake · ~{r.estimatedGrams} g
                {r.confidence != null
                  ? " · " + r.confidence + "% confidence"
                  : ""}
              </Text>
            )}
            {open === r.id && <ClipPreview clip={r} />}
            <Action
              title={open === r.id ? "Close preview" : "View moment"}
              onPress={() => setOpen(open === r.id ? undefined : r.id)}
            />
          </View>
        );
      })}
      {recordings && recordings.length > limit && (
        <Action
          title="Show more moments"
          onPress={() => setLimit(limit + 12)}
        />
      )}
      {recordings?.length === 0 && (
        <Text style={ui.muted}>
          No moments yet. Recorded visits appear here after a recorder is
          connected.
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
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const { shown, remaining, older } = trainingQueue(clips, skipped, waiting);
  const clip = shown[0];
  return (
    <Modal
      animationType="slide"
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <SafeAreaView
        style={[ui.page, { paddingHorizontal: 16, gap: 10, paddingBottom: 12 }]}
      >
        <StatusBar style="dark" />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={ui.title} accessibilityLiveRegion="polite">
              {remaining}{" "}
              {skipped.length || before ? "left this session" : "waiting"}
            </Text>
            {!!(skipped.length || before) && (
              <Text style={ui.muted}>Skipped clips stay in the queue.</Text>
            )}
          </View>
          <Action title="Close" disabled={busy} onPress={close} />
        </View>
        {!!notice && (
          <Text accessibilityRole="alert" style={ui.muted}>
            {notice}
          </Text>
        )}
        {clip ? (
          <ReviewCard
            key={clip.id + JSON.stringify(identity(clip).expectedGuess)}
            {...props}
            clip={clip}
            busy={busy}
            setBusy={setBusy}
            setNotice={setNotice}
            skip={() => {
              setNotice("");
              setSkipped((ids) => [...ids, clip.id]);
            }}
          />
        ) : (
          <>
            <Text style={ui.title}>
              {older
                ? "More guesses to review"
                : skipped.length || before
                  ? "All remaining guesses skipped"
                  : "No more guesses to review"}
            </Text>
            {!!older && (
              <Action
                primary
                title={"Review " + remaining + " older guesses"}
                onPress={() => setBefore?.(older)}
              />
            )}
            {(skipped.length > 0 || !!before) && (
              <Action
                title="Show skipped guesses"
                onPress={() => {
                  setSkipped([]);
                  setBefore?.("");
                }}
              />
            )}
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}
function ReviewCard({
  clip,
  pets,
  formats,
  onSaved,
  busy,
  setBusy,
  skip,
  setNotice,
}: ReviewProps & {
  setNotice: (message: string) => void;
  clip: Recording;
  busy: boolean;
  setBusy: (value: boolean) => void;
  skip: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [playing, setPlaying] = useState(false),
    [editing, setEditing] = useState(false),
    [error, setError] = useState("");
  const { expectedGuess, ids } = identity(clip);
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
      (action === "confirm" && !confirmable)
    )
      return;
    const choice =
      action === "reject"
        ? { rejectSuggestion: true }
        : action === "confirm"
          ? { petIds: ids }
          : selected.length
            ? { petIds: selected }
            : { noAnimals: true };
    saving.current = true;
    setNotice("");
    setBusy(true);
    setError("");
    try {
      await saveLabels(clip, choice);
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setNotice(
          "This moment changed. Your choice wasn’t saved. Check the refreshed queue before deciding.",
        );
        setEditing(false);
        await onSaved();
      } else
        setError(e instanceof Error ? e.message : "Couldn’t save the review.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const origin = useRef<{ x: number; y: number } | null>(null);
  const wide = width > height && width > 580;
  return (
    <View style={{ flex: 1, gap: 12, flexDirection: wide ? "row" : "column" }}>
      <View
        onStartShouldSetResponder={() => !editing && !playing && !busy}
        onResponderGrant={({ nativeEvent: e }) => {
          origin.current = { x: e.pageX, y: e.pageY };
        }}
        onResponderTerminate={() => {
          origin.current = null;
        }}
        onResponderRelease={({ nativeEvent: e }) => {
          const start = origin.current;
          origin.current = null;
          if (!start || editing || playing || busy) return;
          const action = swipeDecision(e.pageX - start.x, e.pageY - start.y);
          if (action) void save(action);
        }}
        style={{
          height: wide
            ? "100%"
            : Math.min(height * 0.32, ((width - 32) * 9) / 16),
          width: wide ? "50%" : "100%",
          backgroundColor: "#152e25",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        <Media clip={clip} playing={playing} />
      </View>
      <ScrollView
        contentContainerStyle={{ gap: 10, paddingBottom: 12 }}
        style={{ flex: 1 }}
      >
        {!editing && (
          <>
            <SuggestedPets pets={known} />
            {!confirmable && (
              <Text style={ui.error}>
                A suggested pet is unavailable. Check the labels before saving.
              </Text>
            )}
          </>
        )}
        <Text style={ui.muted}>
          {formats.dateTime(clip.startedAt)} · {clip.durationSeconds}s
        </Text>
        {editing ? (
          <PetChoices
            pets={pets}
            initial={known.map((p) => p.id)}
            busy={busy}
            onSave={(values) => void save("edit", values)}
            cancel={() => {
              setEditing(false);
              setError("");
            }}
          />
        ) : (
          <>
            <ReviewActions
              busy={busy}
              confirmable={confirmable}
              save={(action) => void save(action)}
              skip={skip}
            />
            <Action
              title="Tell me who’s in it"
              disabled={busy}
              onPress={() => {
                setEditing(true);
                setError("");
              }}
            />
          </>
        )}
        {!!error && (
          <>
            <Text style={ui.error} accessibilityRole="alert">
              {error}
            </Text>
            <Action
              title="Reload guesses"
              disabled={busy}
              onPress={() => void onSaved()}
            />
          </>
        )}
        <Action
          title={playing ? "Show thumbnail" : "Watch full moment"}
          onPress={() => setPlaying(!playing)}
        />
        {!editing && !playing && (
          <Text style={ui.muted}>
            Swipe the preview left for Nope or right for Yep. Check the whole
            moment first.
          </Text>
        )}
        <WebLink
          path={"/moments/" + clip.id}
          title="Open this moment on the web"
        />
      </ScrollView>
    </View>
  );
}

async function saveLabels(
  clip: Recording,
  choice:
    | { petIds: string[] }
    | { noAnimals: boolean }
    | { rejectSuggestion: boolean },
) {
  const result = await request<{ saved: boolean }>(
    "/api/v1/recordings/" + clip.id,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...choice, ...reviewExpectation(clip) }),
    },
  );
  if (!result.saved) throw Error("The review wasn’t saved. Try again.");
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
          "This moment changed",
          "Your choice wasn’t saved. Refresh the list to see the latest labels.",
          [{ text: "Refresh", onPress: () => void onSaved() }],
          { cancelable: false },
        );
      } else setError(e instanceof Error ? e.message : "Couldn’t save labels.");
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
          title="Edit labels"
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
