import { IntakeChart } from "../../IntakeChart";
import { MediaScrollView } from "../../ZoomSurface";
import { speciesLabel } from "../../../../web/src/lib/language";
import { useTranslate } from "../../language";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import App from "../../../App";
import { useDateFormats, type DateFormats } from "../../dates";
import { validDay } from "../../calendar";
import { request, type Pet, type Recording } from "../../api";
import { PetPortrait } from "../../AnimalPhoto";
import { DaySection } from "../../DaySection";
import { PetSummary } from "../../PetSummary";
import { TrainingPhotos } from "../../TrainingPhotos";
import { ClipPreview, MomentCorrection } from "../../Moments";
import { useResource, useSubmission } from "../../resource";
import { Action, BackLink, RequestState, ui, WebLink } from "../../ui";
import { identity } from "../../labels";
import {
  petProfileMoments,
  hasSuggestedIdentity,
} from "../../../../web/src/lib/moment-activity";

import { WeightHistory } from "../../WeightHistory";
import type { Reading as Weight } from "../../weight-plot";

export default function AnimalProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <App>
      <Profile id={id} key={id} />
    </App>
  );
}
function Profile({ id }: { id: string }) {
  const tr = useTranslate();

  const router = useRouter();
  const formats = useDateFormats();
  const base = "/api/v1/pets/" + encodeURIComponent(id);
  const profile = useResource<{ pet: Pet; canEdit: boolean }>(base);
  const weights = useResource<{ weights: Weight[] }>(base + "/weights");
  const clips = useResource<{ recordings: Recording[] }>(
    "/api/v1/recordings?petId=" +
      encodeURIComponent(id) +
      "&includeSuggested=1",
  );
  const pets = useResource<{ pets: Pet[] }>(
    profile.data?.canEdit ? "/api/v1/pets" : null,
  );
  const [revision, setRevision] = useState(0);
  async function refreshMoments() {
    setRevision((value) => value + 1);
    await clips.refresh();
  }
  const [open, setOpen] = useState<string>();
  const [limit, setLimit] = useState(8);
  const visible = clips.data && petProfileMoments(clips.data.recordings, id);
  const suggestions = visible?.filter(hasSuggestedIdentity).length ?? 0;
  const confirmed = (visible?.length ?? 0) - suggestions;
  const details = profile.data;
  return (
    <MediaScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        padding: 18,
        gap: 16,
        width: "100%",
        maxWidth: 700,
        alignSelf: "center",
      }}
    >
      <BackLink
        title={tr("Pets")}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace("/pets")
        }
      />
      <RequestState resource={profile} name="animal profile" />
      {details && (
        <>
          <Text accessibilityRole="header" style={[ui.title, { fontSize: 30 }]}>
            {details.pet.name}
          </Text>
          <Text style={ui.muted}>
            {[speciesLabel(details.pet.species, tr), details.pet.breed]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {!!details.pet.photoFilename && (
            <PetPortrait path={base + "/photo"} label={details.pet.name} />
          )}
          {!!details.pet.notes && (
            <Text style={ui.muted}>{details.pet.notes}</Text>
          )}
          {details.pet.identifyingFeatures !== undefined &&
            (details.canEdit || !!details.pet.identifyingFeatures) && (
              <Features
                key={details.pet.identifyingFeatures}
                initial={details.pet.identifyingFeatures ?? ""}
                base={base}
                editable={details.canEdit}
              />
            )}
          {formats.error && (
            <Text style={ui.error}>
              {tr("Date settings unavailable. Using")} {formats.timeZone}.
            </Text>
          )}
          <View style={ui.card}>
            <Text style={ui.title}>{tr("Weight history")}</Text>
            <RequestState resource={weights} name="weight history" />
            {weights.data && (
              <WeightHistory
                weights={weights.data.weights}
                target={details.pet.targetWeightGrams}
                formats={formats}
              />
            )}
            {formats.ready && details.canEdit && (
              <WeightEntry
                base={base}
                formats={formats}
                refresh={weights.refresh}
              />
            )}
          </View>
          <PetSummary
            key={weights.data?.weights.length ?? 0}
            base={base}
            formats={formats}
          />
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.title}>
              {tr("Estimated food intake")}
              {" · "}
              <Text style={ui.link}>{tr("Beta")}</Text>
            </Text>
            <IntakeChart base={base} zone={formats.timeZone} />
            <Text style={ui.muted}>
              {tr("Feeder visits alone cannot tell us how much your pet ate.")}
            </Text>
          </View>
          <DaySection
            pet={details.pet}
            formats={formats}
            revision={revision}
            onSaved={clips.refresh}
          />
          {formats.ready && (
            <Birthday
              pet={details.pet}
              editable={details.canEdit}
              formats={formats}
              base={base}
            />
          )}

          {details.canEdit && (
            <TrainingPhotos petId={id} name={details.pet.name} />
          )}
          <Text style={ui.title}>{tr("Recent moments and labels")}</Text>
          <RequestState resource={clips} name="moments" />
          <RequestState resource={pets} name="pets for label editing" />
          {visible && (
            <Text style={ui.muted}>
              {confirmed}{" "}
              {confirmed === 1
                ? tr("confirmed moment")
                : tr("confirmed moments")}
              {suggestions > 0 &&
                ` · ${suggestions} ${suggestions === 1 ? "AI suggestion" : "AI suggestions"}`}
            </Text>
          )}
          {visible?.slice(0, limit).map((c) => (
            <View key={c.id} style={ui.card}>
              <Text style={ui.muted}>
                {formats.dateTime(c.startedAt)} · {c.durationSeconds}s
              </Text>
              {open === c.id ? (
                <>
                  <ClipPreview clip={c} />
                  <Action
                    title={tr("Close preview")}
                    onPress={() => setOpen(undefined)}
                  />
                </>
              ) : (
                <Action
                  title={tr("View moment")}
                  onPress={() => setOpen(c.id)}
                />
              )}
              <MomentLabel
                clip={c}
                pet={details.pet}
                canEdit={details.canEdit}
                onRemoved={refreshMoments}
              />
              {details.canEdit && pets.data && (
                <MomentCorrection
                  clip={c}
                  pets={pets.data.pets}
                  onSaved={refreshMoments}
                />
              )}
            </View>
          ))}
          {visible && visible.length > limit && (
            <Action
              title={tr("Show more moments")}
              onPress={() => setLimit(limit + 8)}
            />
          )}
          <WebLink
            path={"/app/pets/" + id}
            title={tr("Full profile on the web")}
          />
        </>
      )}
    </MediaScrollView>
  );
}

async function save(path: string, body: unknown, method: string) {
  const result = await request<{ saved: boolean }>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!result.saved) throw Error("Couldn’t save. Please try again.");
}
function Features({
  initial,
  base,
  editable,
}: {
  initial: string;
  base: string;
  editable: boolean;
}) {
  const tr = useTranslate();
  const [value, setValue] = useState(initial),
    [saved, setSaved] = useState(initial),
    [error, setError] = useState("");
  const { busy, begin, finish } = useSubmission();
  async function submit() {
    if (!begin()) return;
    setError("");
    const identifyingFeatures = value.trim();
    try {
      await save(base, { identifyingFeatures }, "PATCH");
      setSaved(identifyingFeatures);
      setValue(identifyingFeatures);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : tr("Couldn’t save. Please try again."),
      );
    } finally {
      finish();
    }
  }
  return (
    <View style={ui.card}>
      <Text style={ui.title}>{tr("Identifying features")}</Text>
      {editable ? (
        <>
          <Text style={ui.muted}>
            {tr(
              "Describe visible markings, ears, tail or collar to help local AI verify matches. Leave out names and contact details.",
            )}
          </Text>
          <TextInput
            multiline
            maxLength={500}
            accessibilityLabel={tr("Identifying features")}
            style={[ui.input, { minHeight: 90, textAlignVertical: "top" }]}
            editable={!busy}
            value={value}
            onChangeText={(v) => {
              setValue(v);
              setError("");
            }}
          />
          {!!error && (
            <Text accessibilityRole="alert" style={ui.error}>
              {error}
            </Text>
          )}
          <Action
            title={busy ? tr("Saving…") : tr("Save features")}
            disabled={busy || value.trim() === saved}
            onPress={() => void submit()}
          />
        </>
      ) : (
        <Text style={ui.muted}>{initial}</Text>
      )}
    </View>
  );
}
function Birthday({
  pet,
  editable,
  formats,
  base,
}: {
  pet: Pet;
  editable: boolean;
  formats: DateFormats;
  base: string;
}) {
  const tr = useTranslate();

  const [dob, setDob] = useState(pet.dateOfBirth ?? "");
  const [saved, setSaved] = useState(dob);
  const [error, setError] = useState("");
  const { busy, begin, finish } = useSubmission();
  async function submit() {
    if (dob && (!validDay(dob) || dob > formats.today)) {
      setError(tr("Enter a valid date up to today in YYYY-MM-DD format."));
      return;
    }
    if (!begin()) return;
    setError("");
    try {
      await save(base, { dateOfBirth: dob || null }, "PATCH");
      setSaved(dob);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn’t save birthday."));
    } finally {
      finish();
    }
  }
  return (
    <View style={ui.card}>
      <Text style={ui.title}>{tr("Birthday")}</Text>
      <Text accessibilityLiveRegion="polite" style={ui.muted}>
        {saved
          ? tr("Saved birthday ·") + " " + formats.date(saved)
          : tr("No birthday recorded.")}
      </Text>
      {editable && (
        <>
          <Text style={ui.link}>{tr("Date of birth (YYYY-MM-DD)")}</Text>
          <TextInput
            accessibilityLabel={tr("Date of birth YYYY-MM-DD")}
            placeholder={tr("YYYY-MM-DD")}
            style={ui.input}
            editable={!busy}
            value={dob}
            onChangeText={(v) => {
              setDob(v);
              setError("");
            }}
            maxLength={10}
          />
          {!!error && (
            <Text accessibilityRole="alert" style={ui.error}>
              {error}
            </Text>
          )}
          <Action
            title={
              busy
                ? tr("Saving…")
                : !dob && saved
                  ? tr("Remove birthday")
                  : tr("Save birthday")
            }
            disabled={busy || dob === saved}
            onPress={() => void submit()}
          />
        </>
      )}
    </View>
  );
}

function WeightEntry({
  base,
  formats,
  refresh,
}: {
  base: string;
  formats: DateFormats;
  refresh: () => Promise<void>;
}) {
  const tr = useTranslate();

  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState(""),
    [day, setDay] = useState(formats.today),
    { busy, begin, finish } = useSubmission();
  const [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  async function submit() {
    if (!begin()) return;
    setError("");
    setSaved("");
    try {
      const value = Number(kg.trim().replace(",", "."));
      if (
        !/^\d+(?:[.,]\d{1,3})?$/.test(kg.trim()) ||
        value < 0.001 ||
        value > 2000
      )
        throw Error(
          tr(
            "Enter a weight between 0.001 and 2,000 kg, with up to three decimal places.",
          ),
        );
      const measuredAt = formats.measurement(day);
      await save(base + "/weights", { kg: value, measuredAt }, "POST");
      setSaved(
        tr("Saved") +
          " " +
          value +
          (" " + tr("kg for") + " ") +
          formats.date(day) +
          ".",
      );
      setKg("");
      setDay(formats.today);
      setOpen(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn’t record weight."));
    } finally {
      finish();
    }
  }
  if (!open)
    return (
      <>
        {!!saved && (
          <Text style={ui.link} accessibilityLiveRegion="polite">
            {saved}
          </Text>
        )}
        <Action
          title={tr("Record weight")}
          onPress={() => {
            setSaved("");
            setOpen(true);
          }}
        />
      </>
    );
  return (
    <>
      <Text style={ui.link}>{tr("Weight in kilograms")}</Text>
      <TextInput
        style={ui.input}
        editable={!busy}
        accessibilityLabel={tr("Weight in kilograms")}
        placeholder={tr("e.g. 4.25")}
        keyboardType="decimal-pad"
        value={kg}
        onChangeText={(v) => {
          setKg(v);
          setSaved("");
          setError("");
        }}
      />
      <Text style={ui.link}>{tr("Measurement date (YYYY-MM-DD)")}</Text>
      <Text style={ui.muted}>{formats.timeZone}</Text>
      <TextInput
        style={ui.input}
        accessibilityLabel={tr("Weight measurement date YYYY-MM-DD")}
        editable={!busy}
        maxLength={10}
        value={day}
        onChangeText={(v) => {
          setDay(v);
          setError("");
          setSaved("");
        }}
      />
      {day !== formats.today && (
        <Action
          title={tr("Use today")}
          disabled={busy}
          onPress={() => {
            setDay(formats.today);
            setError("");
          }}
        />
      )}
      {!!error && (
        <Text style={ui.error} accessibilityRole="alert">
          {error}
        </Text>
      )}

      <Action
        primary
        title={busy ? tr("Saving…") : tr("Record weight entry")}
        disabled={busy || !kg.trim()}
        onPress={() => void submit()}
      />
      <Action
        title={tr("Cancel")}
        disabled={busy}
        onPress={() => {
          setDay(formats.today);
          setKg("");
          setError("");
          setOpen(false);
        }}
      />
    </>
  );
}

function MomentLabel({
  clip,
  pet,
  canEdit,
  onRemoved,
}: {
  clip: Recording;
  pet: Pet;
  canEdit: boolean;
  onRemoved: () => Promise<void>;
}) {
  const tr = useTranslate();

  const { busy: saving, begin, finish } = useSubmission();
  const [error, setError] = useState("");
  const confirmed = identity(clip).confirmed.includes(pet.id);
  const guess = identity(clip).expectedGuess ? clip.recognition : null;
  if (!confirmed && !guess?.matches.some((m) => m.petId === pet.id))
    return null;

  async function remove() {
    setError("");
    if (!begin()) return;
    try {
      const result = await request<{ saved: boolean }>(
        `/api/v1/recordings/${clip.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            removePetId: pet.id,
            expectedGuess: guess
              ? {
                  version: guess.referenceVersion ?? null,
                  petIds: guess.matches.map((m) => m.petId),
                }
              : undefined,
          }),
        },
      );
      if (!result.saved) throw new Error(tr("Could not update this moment."));
      await onRemoved();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : tr("Could not update this moment."),
      );
    } finally {
      finish();
    }
  }

  const action = guess
    ? tr("Dismiss guess for {0}", pet.name)
    : tr("Remove {0}’s label", pet.name);
  return (
    <>
      <Text style={{ color: "#52665b", marginTop: 4 }}>
        {guess ? tr("AI suggestion") : tr("Confirmed")}
      </Text>
      {canEdit && (
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          style={{ minHeight: 44, justifyContent: "center" }}
          onPress={() =>
            Alert.alert(
              action + "?",
              tr(
                "The recording and all other animals’ labels will stay in place.",
              ),
              [
                { text: tr("Cancel"), style: "cancel" },
                {
                  text: guess ? tr("Dismiss") : tr("Remove"),
                  onPress: () => void remove(),
                },
              ],
            )
          }
        >
          <Text style={{ color: "#254d3e", fontWeight: "600" }}>
            {saving ? tr("Saving…") : action}
          </Text>
        </Pressable>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: "#9b302a" }}>
          {error}
        </Text>
      )}
    </>
  );
}
