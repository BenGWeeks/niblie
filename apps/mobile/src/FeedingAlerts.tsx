import { useSubmission } from "./resource";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import Constants from "expo-constants";
import {
  AndroidImportance,
  getNotificationChannelAsync,
  getPermissionsAsync,
  getExpoPushTokenAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications";
import { ApiError, request } from "./api";
import {
  feedAlertTitle,
  type FeedBanners,
} from "../../web/src/lib/manual-feed";
import type { DateFormats } from "./dates";
import { Action, ui, WebLink } from "./ui";

setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

type State = FeedBanners & {
  ready: boolean;
  subscribed: boolean;
};
type Quiet = {
  quietHours: boolean;
  quietStart: string;
  quietEnd: string;
  timeZone: string;
};
type Permission = "allowed" | "blocked" | "ask" | "unknown";
const path = "/api/v1/notifications/feeding";
const alertStyle = [
  ui.card,
  { backgroundColor: "#fff1ed", borderLeftWidth: 4, borderColor: "#b93830" },
];
const alertTitle = [ui.title, { color: "#902b25" }];
const actions = [ui.row, { justifyContent: "space-between" as const }];

function AlertAction({
  title,
  name,
  disabled,
  onPress,
}: {
  title: "Dismiss" | "Undo" | "Restore";
  name: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        title === "Undo" ? "Undo dismissal" : title + " alert for " + name
      }
      accessibilityHint={
        title === "Dismiss"
          ? "Hides this alert for your account only"
          : undefined
      }
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 44,
        justifyContent: "center",
        paddingHorizontal: 6,
        opacity: pressed || disabled ? 0.55 : 1,
      })}
    >
      <Text style={ui.link}>{title}</Text>
    </Pressable>
  );
}

async function permission(): Promise<Permission> {
  const status = await getPermissionsAsync();
  if (!status.granted) return status.canAskAgain ? "ask" : "blocked";
  if (Platform.OS === "android") {
    const channel = await getNotificationChannelAsync("feeding");
    if (channel?.importance === AndroidImportance.NONE) return "blocked";
  }
  return "allowed";
}

async function registerPhone() {
  if (Platform.OS === "android")
    await setNotificationChannelAsync("feeding", {
      name: "Feeding problems",
      importance: AndroidImportance.HIGH,
    });
  const result = await requestPermissionsAsync();
  if (!result.granted || (await permission()) !== "allowed")
    throw Error("Allow feeding notifications in phone settings to continue.");
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId)
    throw Error("Install a push-enabled Niblie build to receive alerts.");
  const token = await getExpoPushTokenAsync({ projectId }).catch(() => null);
  if (!token)
    throw Error(
      "Couldn’t register this phone. Check your connection and use a push-enabled build.",
    );
  await request(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pushToken: token.data }),
  });
}

export function FeedingAlerts({
  formats,
  revision,
  settings = false,
}: {
  formats: DateFormats;
  revision: number;
  settings?: boolean;
}) {
  const [data, setData] = useState<State>();
  const [quiet, setQuiet] = useState<Quiet>();
  const [access, setAccess] = useState<Permission>("unknown");
  const [message, setMessage] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [undo, setUndo] = useState<string>();
  const [failed, setFailed] = useState(false);
  const { busy, begin, finish } = useSubmission();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    const [state, prefs, phone] = await Promise.all([
      request<State>(path).catch(() => null),
      settings
        ? request<{ preferences: Quiet }>(
            "/api/v1/notifications/preferences",
          ).catch(() => null)
        : null,
      settings
        ? permission().catch(() => "unknown" as const)
        : ("unknown" as const),
    ]);
    if (id !== generation.current) return;
    setFailed(!state);
    setData(state ?? undefined);
    setAccess(phone);
    setQuiet(prefs?.preferences);
  }, [settings]);
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      listener.remove();
    };
  }, [refresh, revision]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  async function changeBanner(alertId: string, dismissed: boolean) {
    if (!begin()) return;
    setBannerError("");
    try {
      const banners = await request<FeedBanners>(path, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId, dismissed }),
      });
      // A poll started before the change must not put the old banner back.
      generation.current++;
      setData((previous) => previous && { ...previous, ...banners });
      setFailed(false);
      setUndo(dismissed ? alertId : undefined);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setBannerError("The report has changed. Check the latest alerts.");
        await refresh();
      } else {
        setBannerError("Couldn’t update this alert. Try again.");
      }
    } finally {
      finish();
    }
  }
  async function toggle(remove: boolean) {
    if (!begin()) return;
    setMessage("");
    try {
      if (remove) await request(path, { method: "DELETE" });
      else await registerPhone();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Couldn’t update phone alerts.",
      );
    } finally {
      await refresh();
      finish();
    }
  }
  if (!data)
    return failed ? (
      <View style={ui.card}>
        <Text accessibilityRole="alert" style={ui.error}>
          Couldn’t check for failed feeds.
        </Text>
        <Action title="Check again" onPress={() => void refresh()} />
      </View>
    ) : (
      <Text style={ui.muted}>Checking feeding reports…</Text>
    );
  const enabled = data.ready && data.subscribed && access === "allowed";
  const lastDismissed = data.dismissed?.find((r) => r.alertId === undo);
  return (
    <>
      {!!bannerError && (
        <Text accessibilityRole="alert" style={ui.error}>
          {bannerError}
        </Text>
      )}
      {lastDismissed && (
        <View style={actions}>
          <Text accessibilityLiveRegion="polite" style={ui.muted}>
            Alert dismissed for you.
          </Text>
          <AlertAction
            title="Undo"
            name={lastDismissed.name}
            disabled={busy}
            onPress={() => void changeBanner(lastDismissed.alertId, false)}
          />
        </View>
      )}
      {[...(data.checks ?? []), ...data.alerts].map((report) => {
        const { alertId, deviceId, name } = report;
        return (
          <View
            key={alertId ?? ("id" in report ? report.id : deviceId)}
            accessibilityRole="alert"
            style={alertStyle}
          >
            <Text style={alertTitle}>
              {feedAlertTitle(report, formats.wallTime)}
            </Text>
            {"requestedAt" in report ? (
              <Text>
                Manual feed requested {formats.dateTime(report.requestedAt)}.
                Check the feeder and bowl before sending more.
              </Text>
            ) : (
              <>
                <Text>
                  {report.output
                    ? "Check the bowl and feeder."
                    : "Check the feeder and food supply."}
                </Text>
                <Text style={ui.muted}>
                  {report.capturedAt
                    ? (report.output
                        ? "Reported locally "
                        : "Saved report from ") +
                      formats.dateTime(report.capturedAt)
                    : "Last report time unknown"}
                </Text>
              </>
            )}
            <View style={actions}>
              <WebLink path={"/app/devices/" + deviceId} title="View feeder" />
              {alertId && (
                <AlertAction
                  title="Dismiss"
                  name={name}
                  disabled={busy}
                  onPress={() => void changeBanner(alertId, true)}
                />
              )}
            </View>
          </View>
        );
      })}
      {settings && (
        <View style={ui.card}>
          <Text style={ui.title}>Feeding alerts</Text>
          <Text style={ui.muted}>
            {!data.ready
              ? "Phone alerts aren’t configured on this server. Failed reports can still appear here."
              : enabled
                ? "Enabled for this phone, sign-in and household. Alerts cover failed feeds and manual feeds that need checking."
                : access === "blocked"
                  ? "Notifications are blocked on this phone."
                  : access === "unknown"
                    ? "Couldn’t verify phone permission."
                    : data.subscribed
                      ? "This account is subscribed. Phone permission is still needed."
                      : "Off for this sign-in. Turn on alerts for new failed feed reports."}
          </Text>
          {data.ready && (
            <>
              <Text style={ui.muted}>
                {quiet
                  ? quiet.quietHours
                    ? "Quiet hours · " +
                      formats.wallTime(quiet.quietStart) +
                      "–" +
                      formats.wallTime(quiet.quietEnd) +
                      " (" +
                      quiet.timeZone +
                      "). Alerts during this time are skipped."
                    : "Quiet hours are off."
                  : "Quiet hours unavailable. Check notification settings."}
              </Text>
              {access === "blocked" || access === "unknown" ? (
                <Action
                  title="Open phone settings"
                  onPress={() =>
                    void Linking.openSettings().catch(() =>
                      setMessage(
                        "Open your phone’s notification settings for Niblie.",
                      ),
                    )
                  }
                />
              ) : (
                !enabled && (
                  <Action
                    title={busy ? "Updating…" : "Enable feeding alerts"}
                    disabled={busy}
                    onPress={() => void toggle(false)}
                  />
                )
              )}
              {data.subscribed && (
                <Action
                  title={
                    enabled
                      ? "Turn off feeding alerts on this phone"
                      : "Remove this phone’s subscription"
                  }
                  disabled={busy}
                  onPress={() => void toggle(true)}
                />
              )}
            </>
          )}
          {!!message && (
            <Text accessibilityRole="alert" style={ui.error}>
              {message}
            </Text>
          )}
          <WebLink title="Notification settings" path="/app/notifications" />
        </View>
      )}
      {settings && !!data.dismissed?.length && (
        <View style={ui.card}>
          <Text style={ui.title}>Dismissed alerts</Text>
          <Text style={ui.muted}>
            Hidden for you only. Any required bowl checks still apply.
          </Text>
          {data.dismissed.map((report) => {
            const at =
              "requestedAt" in report ? report.requestedAt : report.capturedAt;
            return (
              <View key={report.alertId}>
                <Text style={[ui.actionText, { textAlign: "left" }]}>
                  {feedAlertTitle(report, formats.wallTime)}
                </Text>
                <View style={actions}>
                  <Text style={ui.muted}>
                    {at ? formats.dateTime(at) : "Time unknown"}
                  </Text>
                  <AlertAction
                    title="Restore"
                    name={report.name}
                    disabled={busy}
                    onPress={() => void changeBanner(report.alertId, false)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}
