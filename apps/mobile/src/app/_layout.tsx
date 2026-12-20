import "../local-notifications-task";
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
    // Open a fixed authenticated route. No private links or identifiers are
    // needed in the notification payload.
    router.navigate("/notifications");
    clearLastNotificationResponse();
  }, [response, router]);
  return <Stack screenOptions={{ headerShown: false, animation: "fade" }} />;
}
