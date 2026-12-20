import "../local-notifications-task";
import { LanguageProvider } from "../language";
import { opaque } from "../local-notifications-state";
import { useEffect, useRef } from "react";
import { Stack, useRouter } from "expo-router";
import {
  clearLastNotificationResponse,
  DEFAULT_ACTION_IDENTIFIER,
  useLastNotificationResponse,
} from "expo-notifications";

export default function Layout() {
  const router = useRouter();
  const response = useLastNotificationResponse();
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (response?.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return;
    const { request, date } = response.notification;
    if (request.content.data?.screen !== "notifications") return;
    const key = request.identifier + ":" + date;
    if (opened.current === key) return;
    opened.current = key;
    const tap = request.content.data?.tap;
    // The payload is never interpreted as a URL, media path or camera ID.
    router.push(
      opaque(tap)
        ? { pathname: "/notifications", params: { tap } }
        : "/notifications",
    );
    clearLastNotificationResponse();
  }, [response, router]);
  return (
    <LanguageProvider>
      <Stack screenOptions={{ headerShown: false, animation: "fade" }} />
    </LanguageProvider>
  );
}
