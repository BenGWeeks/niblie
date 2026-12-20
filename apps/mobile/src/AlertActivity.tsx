import { MediaScrollView } from "./ZoomSurface";
import { useTranslate } from "./language";
import { useEffect, useRef } from "react";
import { useIsFocused, useRouter } from "expo-router";
import { Text, View } from "react-native";
import type { Device } from "./api";
import { useCameraOpen } from "./CameraView";
import { useDateFormats } from "./dates";
import { cameraMode } from "./labels";
import { freshCameraEvent } from "./local-notifications-state";
import { ClipPreview } from "./Moments";
import { useResource } from "./resource";
import { Action, BackLink, RequestState, ui } from "./ui";

type Alert = {
  now: number;
  event: {
    id: string;
    startedAt: string;
    durationSeconds: number;
    deviceId: string;
    deviceName: string;
    suggested: boolean;
    petNames: string[];
  } | null;
};

// Rendered only within the authenticated household and two-factor boundary.
// A tap never grants access to media. The server has to resolve it first.
export function AlertActivity({
  tap,
  open,
}: {
  tap: string;
  open: (device: Device) => void;
}) {
  const tr = useTranslate();

  const router = useRouter();
  const focused = useIsFocused();
  const viewing = useCameraOpen();
  const formats = useDateFormats();
  const alert = useResource<Alert>("/api/v1/notifications/recent?tap=" + tap);
  const event = alert.data?.event;
  const camera = useResource<{ device: Device }>(
    event ? "/api/v1/devices/" + encodeURIComponent(event.deviceId) : null,
  );
  const device = camera.data?.device;
  const mode = device && device.id === event?.deviceId && cameraMode(device);
  const opened = useRef(false);
  const recent =
    event && alert.data && freshCameraEvent(event.startedAt, alert.data.now);
  useEffect(() => {
    if (
      !focused ||
      opened.current ||
      !event ||
      !alert.data ||
      !alert.receivedAt ||
      !device ||
      device.recordedPreview ||
      !mode
    )
      return;
    opened.current = true;
    if (
      freshCameraEvent(
        event.startedAt,
        alert.data.now,
        Date.now() - alert.receivedAt,
      )
    )
      open(device);
  }, [alert.data, alert.receivedAt, device, event, focused, mode, open]);
  return (
    <MediaScrollView
      contentContainerStyle={{
        padding: 16,
        gap: 16,
        maxWidth: 710,
        width: "100%",
        alignSelf: "center",
      }}
    >
      <BackLink
        title={router.canGoBack() ? tr("Back") : tr("Home")}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace("/")
        }
      />
      <RequestState resource={alert} name="camera alert" />
      {alert.data && !event && (
        <Text style={ui.muted}>
          {tr(
            "This moment is no longer in your alerts. It may have expired or your alert settings may have changed.",
          )}
        </Text>
      )}
      {event && (
        <>
          <View style={ui.stack}>
            <Text style={ui.title}>{event.deviceName}</Text>
            <Text style={ui.muted}>
              {tr("Recorded")} {formats.dateTime(event.startedAt)}
            </Text>
            {!!event.petNames.length && (
              <Text style={ui.link}>
                {event.suggested ? tr("AI suggestion ·") + " " : ""}
                {event.petNames.join(", ")}
              </Text>
            )}
          </View>
          {focused && !viewing && (
            <ClipPreview
              clip={event}
              startPlaying={
                !recent ||
                !!device?.recordedPreview ||
                !!camera.error ||
                !!(device && !mode)
              }
            />
          )}
          <RequestState resource={camera} name="camera" />
          {mode && device && (
            <Action
              primary
              title={
                device.recordedPreview
                  ? tr("View latest preview")
                  : mode === "live"
                    ? tr("Watch live")
                    : tr("View camera snapshot")
              }
              onPress={() => open(device)}
            />
          )}
          <Action
            title={tr("Device details")}
            onPress={() =>
              router.push({
                pathname: "/devices/[id]",
                params: { id: event.deviceId },
              })
            }
          />
        </>
      )}
      <Action
        title={tr("All alerts and settings")}
        onPress={() => router.replace("/notifications")}
      />
    </MediaScrollView>
  );
}
