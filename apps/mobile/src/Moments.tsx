import { useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useEvent } from "expo";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import { API_URL, request, type Pet, type Recording } from "./api";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import type { DateFormats } from "./dates";
import { identity, swipeDecision } from "./labels";
import { Action, ui, WebLink } from "./ui";

function Player({ id, cookie }: { id: string; cookie: string }) {
  const player = useVideoPlayer(
    {
      uri: API_URL + "/api/v1/recordings/" + id + "/media",
      headers: { Cookie: cookie },
      contentType: "progressive",
      useCaching: false,
    },
    (p) => p.play(),
  );
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });
  if (status === "error")
    return (
      <Text accessibilityRole="alert" style={{ color: "white", padding: 12 }}>
        Couldn’t play this moment. Try the browser link below.
      </Text>
    );
  return (
    <VideoView
      player={player}
      contentFit="contain"
      nativeControls
      style={{ width: "100%", height: "100%" }}
    />
  );
}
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
  return <Player id={clip.id} cookie={cookie} />;
}

export function ClipPreview({ clip }: { clip: Recording }) {
  const [playing, setPlaying] = useState(false);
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
export function Moments({
  pets,
  formats,
  recordings,
  suggestions,
  onSaved,
}: ReviewProps & { recordings?: Recording[]; suggestions?: Recording[] }) {
  const [review, setReview] = useState(false);
  const [open, setOpen] = useState<string>();
  const [limit, setLimit] = useState(12);
  const queue = suggestions?.filter((r) => identity(r).expectedGuess);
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
                queue.length +
                (queue.length === 1 ? " suggestion" : " suggestions")
              }
              onPress={() => setReview(true)}
            />
          ) : (
            <Text style={ui.muted}>No suggestions waiting for review.</Text>
          )}
          {review && (
            <ReviewQueue
              clips={queue}
              pets={pets}
              formats={formats}
              onSaved={onSaved}
              close={() => setReview(false)}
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
  close,
  ...props
}: ReviewProps & { clips: Recording[]; close: () => void }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const queue = clips.filter((c) => !skipped.includes(c.id));
  const clip = queue[0];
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
          <Text style={[ui.title, { flex: 1 }]}>{queue.length} waiting</Text>
          <Action title="Close" disabled={busy} onPress={close} />
        </View>
        {clip ? (
          <ReviewCard
            key={clip.id + JSON.stringify(identity(clip).expectedGuess)}
            {...props}
            clip={clip}
            busy={busy}
            setBusy={setBusy}
            skip={() => setSkipped((ids) => [...ids, clip.id])}
          />
        ) : (
          <>
            <Text style={ui.title}>
              {skipped.length
                ? "All remaining guesses skipped"
                : "No more guesses to review"}
            </Text>
            {skipped.length > 0 && (
              <Action
                title="Show skipped guesses"
                onPress={() => setSkipped([])}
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
}: ReviewProps & {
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
  const [selected, setSelected] = useState(() => known.map((p) => p.id));
  const saving = useRef(false);
  async function save(action: "confirm" | "reject" | "edit") {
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
    setBusy(true);
    setError("");
    try {
      const result = await request<{ saved: boolean }>(
        "/api/v1/recordings/" + clip.id,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...choice, expectedGuess }),
        },
      );
      if (!result.saved) throw Error("The review wasn’t saved. Try again.");
      await onSaved();
    } catch (e) {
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
        <Text style={ui.title}>
          {editing
            ? "Who’s in this moment?"
            : "AI suggests " +
              (known.map((p) => p.name).join(" and ") ||
                "an unavailable animal")}
        </Text>
        <Text style={ui.muted}>
          {formats.dateTime(clip.startedAt)} · {clip.durationSeconds}s
        </Text>
        {editing ? (
          <>
            <Text style={ui.muted}>
              Select everyone in the clip. Clear every choice if there are no
              animals.
            </Text>
            <View style={ui.row}>
              {pets.map((p) => {
                const checked = selected.includes(p.id);
                return (
                  <Pressable
                    key={p.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={p.name}
                    accessibilityState={{ checked }}
                    disabled={busy}
                    style={[ui.action, checked && ui.primary]}
                    onPress={() =>
                      setSelected((values) =>
                        checked
                          ? values.filter((v) => v !== p.id)
                          : [...values, p.id],
                      )
                    }
                  >
                    <Text
                      style={[ui.actionText, checked && { color: "white" }]}
                    >
                      {checked ? "✓ " : ""}
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Action
              primary
              title={
                busy
                  ? "Saving…"
                  : selected.length
                    ? "Save labels"
                    : "Confirm no animals"
              }
              disabled={busy}
              onPress={() => void save("edit")}
            />
            <Action
              title="Cancel"
              disabled={busy}
              onPress={() => {
                setEditing(false);
                setError("");
              }}
            />
          </>
        ) : (
          <>
            <Text style={ui.muted}>
              {playing
                ? "Check the whole moment before deciding."
                : "Swipe the preview left for Nope or right for Yep. Check the whole moment first."}
            </Text>
            <View style={ui.row}>
              <Action
                title="← Nope"
                label="Dismiss this suggestion"
                disabled={busy}
                onPress={() => void save("reject")}
              />
              <Action title="Skip" disabled={busy} onPress={skip} />
              <Action
                title="Yep →"
                label="Confirm these animals"
                primary
                disabled={busy || !confirmable}
                onPress={() => void save("confirm")}
              />
            </View>
            <Action
              title="Tell me who’s in it"
              disabled={busy}
              onPress={() => {
                setEditing(true);
                setError("");
                setSelected(known.map((p) => p.id));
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
        <WebLink
          path={"/moments/" + clip.id}
          title="Open this moment on the web"
        />
      </ScrollView>
    </View>
  );
}
