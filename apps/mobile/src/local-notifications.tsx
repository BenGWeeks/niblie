import { useTranslate } from "./language";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { useSubmission } from "./resource";
import { Action, ui } from "./ui";
import {
  checkLocalPhone,
  disableLocalPhone,
  enableLocalPhone,
  localPhoneStatus,
  watchLocalPhone,
} from "./local-notifications-task";

// Route stacks can contain more than one App. Only the focused, verified
// household polls. This identity stays in memory and never reaches the OS.
let previous: string | undefined;
export function useLocalPhoneChecks(identity?: string) {
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !identity) return;
    const switched = previous !== undefined && identity !== previous;
    previous = identity;
    if (switched) void disableLocalPhone().catch(() => {});
    const poll = () => {
      if (AppState.currentState === "active")
        void checkLocalPhone().catch(() => {});
    };
    poll();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") poll();
    });
    const interval = setInterval(poll, 60000);
    return () => {
      listener.remove();
      clearInterval(interval);
    };
  }, [identity, focused]);
}

type Status =
  Awaited<ReturnType<typeof localPhoneStatus>> | "unknown" | "loading";
export function LocalPhoneDelivery() {
  const tr = useTranslate();

  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState("");
  const { busy, begin, finish } = useSubmission();
  const refresh = useCallback(async () => {
    try {
      setStatus(await localPhoneStatus());
    } catch {
      setStatus("unknown");
    }
  }, []);
  useEffect(() => {
    const load = () => void refresh();
    const first = setTimeout(load, 0);
    const unsubscribe = watchLocalPhone(load);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      clearTimeout(first);
      unsubscribe();
      sub.remove();
    };
  }, [refresh]);
  async function toggle(enable: boolean) {
    if (!begin()) return;
    setMessage("");
    try {
      if (enable) {
        const result = await enableLocalPhone();
        if (result === "blocked") {
          setStatus("denied");
          return;
        }
        if (result === "empty")
          setMessage(
            tr("Save at least one pet, camera or feeding alert first."),
          );
      } else await disableLocalPhone();
      await refresh();
    } catch {
      setMessage(
        enable
          ? tr(
              "Couldn’t start phone checks. Check the server connection and try again.",
            )
          : tr("Couldn’t turn off phone checks. Try again."),
      );
    } finally {
      finish();
    }
  }
  const enabled = status === "on" || status === "foreground";
  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.title}>
        {tr("Alerts on this phone")}
      </Text>
      <Text style={ui.muted}>
        {tr(
          "This phone can check your server every minute while Niblie is open. Background checks depend on your phone and may be delayed or skipped.",
        )}
      </Text>
      <Text style={ui.muted}>
        {tr(
          "Lock-screen alerts say only that you have updates. In-app alerts remain available when phone checks are off.",
        )}
      </Text>
      <Text accessibilityLiveRegion="polite" style={ui.link}>
        {status === "loading"
          ? tr("Checking phone settings…")
          : status === "unknown"
            ? tr("Couldn’t check phone settings.")
            : status === "blocked" || status === "denied"
              ? tr("Notifications are blocked in phone settings.")
              : status === "on"
                ? tr("On for this sign-in and household")
                : status === "foreground"
                  ? tr(
                      "On while Niblie is open. Background checks are unavailable.",
                    )
                  : tr("Off for this sign-in")}
      </Text>
      {(status === "blocked" || status === "denied") && (
        <Action
          title={tr("Open phone settings")}
          disabled={busy}
          onPress={() =>
            void Linking.openSettings().catch(() =>
              setMessage(
                tr("Open your phone’s notification settings for Niblie."),
              ),
            )
          }
        />
      )}
      {status === "unknown" && (
        <Action title={tr("Check again")} onPress={() => void refresh()} />
      )}
      {status !== "loading" && status !== "unknown" && status !== "denied" && (
        <Action
          title={
            busy
              ? tr("Updating…")
              : enabled || status === "blocked"
                ? tr("Turn off phone checks")
                : tr("Enable phone checks")
          }
          disabled={busy}
          onPress={() => void toggle(!enabled && status !== "blocked")}
        />
      )}
      {!!message && (
        <Text accessibilityRole="alert" style={ui.error}>
          {message}
        </Text>
      )}
    </View>
  );
}
