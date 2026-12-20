import { speciesLabel } from "../../web/src/lib/language";
import { useTranslate } from "./language";
import { useIsFocused, usePreventRemove, useRouter } from "expo-router";
import { useState, useEffect, type ReactNode } from "react";
import {
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { ArrowLeft, Camera, PawPrint, ChevronRight } from "lucide-react-native";
import type { NotificationPreferences } from "../../web/src/lib/notification-preferences";
import { request, type Device, type Pet } from "./api";
import { AnimalPhoto } from "./AnimalPhoto";
import { useDateFormats, type DateFormats } from "./dates";
import {
  cameraKinds,
  cameraLabels,
  selectedKinds,
  setKind,
  type CameraKind,
} from "../../web/src/lib/camera-events";
import { calendarDay } from "../../web/src/lib/calendar-day";
import { FeedingAlerts } from "./FeedingAlerts";
import {
  clockInput,
  follow,
  sameFollows,
  preferenceBody,
  type Following,
} from "./notification-settings";
import { useResource, useSubmission } from "./resource";
import { Action, RequestState, ui } from "./ui";

const preferencesPath = "/api/v1/notifications/preferences";
const activityPath = "/api/v1/notifications/activity";
type PreferencesResponse = {
  preferences: NotificationPreferences;
  deliveryReady: boolean;
};
type Activity = Following & { pets: Pet[]; devices: Device[] };

function useDraft<T>(
  saved: T | undefined,
  commit: (value: T) => Promise<void>,
  equal: (a: T, b: T) => boolean,
) {
  const tr = useTranslate();

  const [draft, setDraft] = useState<T>();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const { begin, busy, finish } = useSubmission();
  function edit(value?: T) {
    if (busy) return;
    setDraft(value);
    setSuccess(false);
    setError("");
  }
  async function save() {
    if (!draft || !begin()) return;
    setError("");
    try {
      await commit(draft);
      setDraft(undefined);
      setSuccess(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tr("Couldn’t save changes. Try again."),
      );
    } finally {
      finish();
    }
  }
  return {
    value: draft ?? saved,
    edit,
    save,
    busy,
    success,
    error,
    dirty: !!draft && !!saved && !equal(draft, saved),
    discard: () => edit(),
  };
}

function Choice({
  label,
  detail,
  value,
  set,
  disabled,
  children,
}: {
  label: string;
  detail?: string;
  value: boolean;
  set: (value: boolean) => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={[label, detail].filter(Boolean).join(", ")}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => set(!value)}
      style={({ pressed }) => [
        ui.row,
        { minHeight: 48, opacity: pressed || disabled ? 0.65 : 1 },
      ]}
    >
      {children}
      <View style={{ flex: 1 }}>
        <Text style={ui.link}>{label}</Text>
        {!!detail && <Text style={ui.muted}>{detail}</Text>}
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          disabled={disabled}
          value={value}
          onValueChange={set}
          trackColor={{ true: "#346550" }}
        />
      </View>
    </Pressable>
  );
}

function SaveActions({
  title,
  state,
}: {
  title: string;
  state: {
    busy: boolean;
    success: boolean;
    error: string;
    dirty: boolean;
    save: () => Promise<void>;
    discard: () => void;
  };
}) {
  const tr = useTranslate();

  return (
    <>
      {!!state.error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {state.error}
        </Text>
      )}
      {state.success && (
        <Text accessibilityLiveRegion="polite" style={ui.link}>
          {tr("Changes saved.")}
        </Text>
      )}
      {state.dirty && (
        <View style={ui.row}>
          <Action
            primary
            title={state.busy ? tr("Saving…") : tr("Save") + " " + title}
            disabled={state.busy}
            onPress={() => void state.save()}
          />
          <Action
            title={tr("Discard")}
            label={tr("Discard changes to") + " " + title}
            disabled={state.busy}
            onPress={state.discard}
          />
        </View>
      )}
    </>
  );
}

function put<T>(path: string, body: unknown) {
  return request<T>(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

type RecentEvent = {
  cameraEvents?: CameraKind[];
  id: string;
  deviceId: string;
  deviceName: string;
  startedAt: string;
  petNames: string[];
  suggested: boolean;
};
function RecentAlerts({
  formats,
  revision,
}: {
  formats: DateFormats;
  revision: number;
}) {
  const tr = useTranslate();

  const router = useRouter();
  const focused = useIsFocused();
  const [limit, setLimit] = useState(3);
  const recent = useResource<{ events: RecentEvent[] }>(
    focused ? "/api/v1/notifications/recent" : null,
  );
  const { refresh } = recent;
  useEffect(() => {
    if (!focused) return;
    const update = () => {
      if (AppState.currentState === "active") void refresh();
    };
    const timer = setInterval(update, 60000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh, focused]);
  useEffect(() => {
    if (revision) void refresh();
  }, [revision, refresh]);
  const events = recent.data?.events;
  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.title}>
        {tr("Recent sightings")}
      </Text>
      {!events && <RequestState resource={recent} name="recent alerts" />}
      {events?.length === 0 && (
        <Text style={ui.muted}>
          {tr("No recent alerts from pets or cameras you follow.")}
        </Text>
      )}
      {events?.slice(0, limit).map((event) => {
        const valid = Number.isFinite(Date.parse(event.startedAt));
        const day = valid
          ? calendarDay(event.startedAt, formats.timeZone)
          : undefined;
        const identity = event.petNames.length
          ? (event.suggested ? tr("AI suggestion ·") + " " : "") +
            event.petNames.join(", ")
          : event.cameraEvents?.map((k) => tr(cameraLabels[k])).join(" · ") ||
            tr("New moment");
        return (
          <Pressable
            key={event.id}
            accessibilityRole="link"
            accessibilityHint={tr("Open this moment in device activity")}
            disabled={!formats.ready}
            style={({ pressed }) => [
              ui.row,
              { minHeight: 52, opacity: pressed ? 0.65 : 1 },
            ]}
            onPress={() =>
              router.push({
                pathname: "/devices/[id]",
                params: {
                  id: event.deviceId,
                  ...(day ? { date: day, moment: event.id } : {}),
                },
              })
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.link}>{identity}</Text>
              <Text style={ui.muted}>
                {event.deviceName} · {formats.dateTime(event.startedAt)}
              </Text>
            </View>
            <ChevronRight size={20} color="#245643" />
          </Pressable>
        );
      })}
      {events && events.length > limit && (
        <Action
          title={tr("Show more alerts")}
          onPress={() => setLimit((value) => value + 8)}
        />
      )}
    </View>
  );
}

export function NotificationSettings() {
  const tr = useTranslate();

  const router = useRouter();
  const formats = useDateFormats();
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const activity = useResource<Activity>(activityPath);
  const preferences = useResource<PreferencesResponse>(preferencesPath);

  const follows = useDraft<Following>(
    activity.data,
    async ({ petIds, deviceIds, cameraTypes }) => {
      const updated = await put<Activity>(activityPath, {
        petIds,
        deviceIds,
        cameraTypes,
      });
      if (!sameFollows(updated, { petIds, deviceIds, cameraTypes })) {
        throw Error(
          tr(
            "Your choices changed on the server. Discard this draft and pull to refresh.",
          ),
        );
      }
      setRevision((v) => v + 1);
      await activity.refresh();
    },
    sameFollows,
  );
  const account = useDraft(
    preferences.data?.preferences,
    async (value) => {
      if (!preferences.data)
        throw Error(tr("Reload your notification settings and try again."));
      const next = preferenceBody(preferences.data.preferences, value);
      const result = await put<{ saved: boolean }>(preferencesPath, next);
      if (!result.saved)
        throw Error(tr("Couldn’t save notification settings. Try again."));
      setRevision((v) => v + 1);
      await preferences.refresh();
    },
    (a, b) =>
      a.feedingProblem === b.feedingProblem &&
      a.quietHours === b.quietHours &&
      (!a.quietHours ||
        (a.quietStart === b.quietStart &&
          a.quietEnd === b.quietEnd &&
          a.timeZone === b.timeZone)),
  );
  const selection = follows.value;
  const prefs = account.value;
  const saving = account.busy || follows.busy;
  const dirty = account.dirty || follows.dirty;
  usePreventRemove(dirty || saving, ({ repeat }) => {
    if (saving) {
      Alert.alert(
        tr("Saving changes"),
        tr("Wait until saving finishes, then go back."),
      );
      return;
    }
    Alert.alert(tr("Discard unsaved notification changes?"), undefined, [
      { text: tr("Keep editing"), style: "cancel" },
      {
        text: tr("Discard"),
        style: "destructive",
        onPress: () => {
          account.discard();
          follows.discard();
          repeat();
        },
      },
    ]);
  });
  async function refresh() {
    if (dirty || saving || refreshing) return;
    setRefreshing(true);
    setRevision((v) => v + 1);
    account.discard();
    follows.discard();
    try {
      await Promise.all([
        formats.refresh(),
        activity.refresh(),
        preferences.refresh(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }
  const lockAccount = account.busy || preferences.loading || refreshing;
  const lockActivity = follows.busy || activity.loading || refreshing;
  return (
    <>
      <View
        style={[
          ui.row,
          {
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: "#dce3d9",
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("Back to Settings")}
          style={[ui.row, { minHeight: 48 }]}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/settings")
          }
        >
          <ArrowLeft size={20} color="#245643" />
          <Text style={ui.link}>{tr("Settings")}</Text>
        </Pressable>
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 14,
          gap: 14,
          width: "100%",
          maxWidth: 710,
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            enabled={!dirty && !saving}
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor="#346550"
          />
        }
      >
        <Text accessibilityRole="header" style={[ui.title, { fontSize: 26 }]}>
          {tr("Notifications")}
        </Text>
        <Text style={ui.muted}>
          {tr(
            "Alerts still appear in Niblie when phone delivery is off. You can change what you follow at any time.",
          )}
        </Text>
        {formats.error && (
          <Text style={ui.error}>
            {tr("Date settings unavailable. Using")} {formats.timeZone}.
          </Text>
        )}
        <RecentAlerts formats={formats} revision={revision} />
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.title}>
            {tr("Follow activity")}
          </Text>
          <Text style={ui.muted}>
            {tr(
              "Pet sightings include AI suggestions and confirmed sightings. Choose activity types for each camera. Muting alerts keeps recording on. Each moment sends at most one alert.",
            )}
          </Text>
          <RequestState resource={activity} name="activity preferences" />
          {activity.data && selection && (
            <>
              <Text accessibilityRole="header" style={ui.link}>
                {tr("Pets")}
              </Text>
              {!activity.data.pets.length && (
                <Text style={ui.muted}>
                  {tr("No pets in this household yet.")}
                </Text>
              )}
              {activity.data.pets.map((p) => (
                <Choice
                  key={p.id}
                  label={p.name}
                  detail={[speciesLabel(p.species, tr), p.breed]
                    .filter(Boolean)
                    .join(" · ")}
                  disabled={lockActivity}
                  value={selection.petIds.includes(p.id)}
                  set={(on) =>
                    follows.edit(follow(selection, "petIds", p.id, on))
                  }
                >
                  {p.photoFilename ? (
                    <AnimalPhoto
                      compact
                      path={
                        "/api/v1/pets/" + encodeURIComponent(p.id) + "/photo"
                      }
                      label={p.name}
                      style={{ width: 42, height: 42, borderRadius: 21 }}
                    />
                  ) : (
                    <PawPrint size={26} color="#346550" />
                  )}
                </Choice>
              ))}
              <Text accessibilityRole="header" style={ui.link}>
                {tr("Cameras")}
              </Text>
              {!activity.data.devices.length && (
                <Text style={ui.muted}>
                  {tr("No cameras in this household yet.")}
                </Text>
              )}
              {activity.data.devices.map((d) => (
                <View key={d.id}>
                  <Choice
                    label={d.name}
                    detail={[
                      d.location,
                      d.model,
                      d.enabled === false ? tr("Disabled") : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    disabled={lockActivity}
                    value={selection.deviceIds.includes(d.id)}
                    set={(on) =>
                      follows.edit(follow(selection, "deviceIds", d.id, on))
                    }
                  >
                    <Camera size={26} color="#346550" />
                  </Choice>
                  {activity.data?.cameraTypes &&
                    selection.deviceIds.includes(d.id) && (
                      <View style={{ paddingLeft: 16, paddingBottom: 8 }}>
                        {cameraKinds.map((kind) => (
                          <Choice
                            key={kind}
                            label={tr(cameraLabels[kind])}
                            disabled={lockActivity}
                            value={selectedKinds(selection, d.id).includes(
                              kind,
                            )}
                            set={(on) =>
                              follows.edit(setKind(selection, d.id, kind, on))
                            }
                          />
                        ))}
                      </View>
                    )}
                </View>
              ))}
              <SaveActions title={tr("follows")} state={follows} />
            </>
          )}
        </View>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.title}>
            {tr("Account preferences")}
          </Text>
          <RequestState resource={preferences} name="account preferences" />
          {preferences.data && prefs && (
            <>
              <Text style={ui.muted}>
                {tr("Applies to all your phones.")}{" "}
                {!preferences.data.deliveryReady &&
                  tr("Enable checks on each phone below to receive alerts.")}
              </Text>
              <Choice
                label={tr("Feeding problems")}
                detail={tr(
                  "Phone alerts for failed feeds and manual feeds that need checking.",
                )}
                disabled={lockAccount}
                value={prefs.feedingProblem}
                set={(feedingProblem) =>
                  account.edit({ ...prefs, feedingProblem })
                }
              />
              <Choice
                label={tr("Quiet hours")}
                detail={tr(
                  "Phone alerts during this period are skipped and won’t arrive later.",
                )}
                disabled={lockAccount}
                value={prefs.quietHours}
                set={(quietHours) => account.edit({ ...prefs, quietHours })}
              />
              {prefs.quietHours ? (
                <>
                  <View style={ui.row}>
                    {(["quietStart", "quietEnd"] as const).map((key) => {
                      const label =
                        key === "quietStart" ? tr("From") : tr("Until");
                      return (
                        <View
                          style={{ flexGrow: 1, flexBasis: 108, gap: 4 }}
                          key={key}
                        >
                          <Text style={ui.muted}>
                            {label} {tr("(24-hour)")}
                          </Text>
                          <TextInput
                            accessibilityLabel={label + tr(", 24-hour time")}
                            selectTextOnFocus
                            keyboardType="number-pad"
                            placeholder={tr("HH:MM")}
                            maxLength={5}
                            editable={!lockAccount}
                            value={prefs[key]}
                            style={ui.input}
                            onChangeText={(text) =>
                              account.edit({
                                ...prefs,
                                [key]: clockInput(text),
                              })
                            }
                          />
                        </View>
                      );
                    })}
                  </View>
                  <Text style={ui.muted}>{tr("Time zone")}</Text>
                  <TextInput
                    accessibilityLabel={tr("Quiet hours time zone")}
                    style={ui.input}
                    maxLength={100}
                    autoCorrect={false}
                    autoCapitalize="none"
                    editable={!lockAccount}
                    value={prefs.timeZone}
                    placeholder="Europe/London"
                    onChangeText={(timeZone) =>
                      account.edit({ ...prefs, timeZone })
                    }
                  />
                  {formats.ready &&
                    !formats.error &&
                    prefs.timeZone !== formats.timeZone && (
                      <Action
                        title={tr("Use") + " " + formats.timeZone}
                        disabled={lockAccount}
                        onPress={() =>
                          account.edit({ ...prefs, timeZone: formats.timeZone })
                        }
                      />
                    )}
                  {prefs.quietStart.length === 5 &&
                    prefs.quietEnd.length === 5 &&
                    prefs.quietStart > prefs.quietEnd && (
                      <Text style={ui.muted}>
                        {tr("Quiet hours end the following day.")}
                      </Text>
                    )}
                </>
              ) : (
                <Text style={ui.muted}>
                  {tr("Time zone ·")} {preferences.data.preferences.timeZone}
                </Text>
              )}
              <SaveActions title={tr("preferences")} state={account} />
            </>
          )}
        </View>
        <FeedingAlerts formats={formats} revision={revision} settings />
      </ScrollView>
    </>
  );
}
