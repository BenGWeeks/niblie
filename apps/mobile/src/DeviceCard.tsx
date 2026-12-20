import { useTranslate } from "./language";
import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import {
  AppState,
  Image,
  Pressable,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type LayoutChangeEvent,
} from "react-native";
import { ChevronRight } from "lucide-react-native";
import type { Device } from "./api";
import { useResource } from "./resource";
import { RequestState, ui } from "./ui";
import type { DateFormats } from "./dates";
import { CameraPreview } from "./CameraView";
import { visiblePreviews, type PreviewLayout } from "./camera-visibility";
import {
  deviceCapabilities,
  deviceStatus,
  waterSummary,
  type Reading,
} from "./device-display";

export function useFountainReadings(enabled: boolean) {
  const focused = useIsFocused();
  const readings = useResource<{ readings: Reading[] }>(
    enabled && focused ? "/api/v1/telemetry" : null,
  );
  const { refresh } = readings;
  useEffect(() => {
    if (!enabled || !focused) return;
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
  }, [enabled, focused, refresh]);
  return readings;
}

function Fountain({
  resource,
  device,
  formats,
}: {
  resource: ReturnType<typeof useFountainReadings>;
  device: Device;
  formats: DateFormats;
}) {
  const tr = useTranslate();

  if (!resource.data || resource.receivedAt == null)
    return <RequestState resource={resource} name="water readings" />;
  const reading = resource.data.readings.find((r) => r.deviceId === device.id);
  if (!reading)
    return (
      <Text style={ui.muted}>
        {tr("No water readings yet. Check the fountain connection.")}
      </Text>
    );
  const summary = waterSummary(reading, formats, resource.receivedAt);
  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.link}>{summary.values}</Text>
      <Text style={ui.muted}>{summary.status}</Text>
    </View>
  );
}

// Camera previews pause while their card is outside the scroll viewport.
export function useCameraPreviews() {
  const viewport = useRef({ top: 0, height: 0 });
  const layouts = useRef(new Map<string, PreviewLayout>());
  const [visible, setVisible] = useState<string[]>([]);
  function update() {
    const { top, height } = viewport.current;
    const ids = visiblePreviews(layouts.current, top, height);
    setVisible((prev) =>
      prev.length === ids.length && prev.every((id, i) => id === ids[i])
        ? prev
        : ids,
    );
  }
  function measure(id: string, bounds: PreviewLayout) {
    layouts.current.set(id, { ...layouts.current.get(id), ...bounds });
    update();
  }
  return {
    visible,
    measure,
    scrollProps: {
      scrollEventThrottle: 90,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        viewport.current = {
          top: nativeEvent.contentOffset.y,
          height: nativeEvent.layoutMeasurement.height,
        };
        update();
      },
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        viewport.current.height = nativeEvent.layout.height;
        update();
      },
    },
  };
}

export function DeviceCard({
  device,
  formats,
  previews,
  readings,
  onOpenCamera,
  onDetails,
  revision,
}: {
  device: Device;
  formats: DateFormats;
  previews: ReturnType<typeof useCameraPreviews>;
  readings: ReturnType<typeof useFountainReadings>;
  onOpenCamera: (device: Device) => void;
  onDetails?: () => void;
  revision: number;
}) {
  const tr = useTranslate();

  const { mode, type } = deviceCapabilities(device, false);
  const status =
    deviceStatus(device, formats) ??
    (onDetails && device.kind === "feeder"
      ? tr("View schedule and feeding activity")
      : null);
  const description = [
    type,
    device.location,
    device.model,
    mode === "snapshot"
      ? "Home Assistant"
      : mode === "live"
        ? tr("Local camera bridge")
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const title = (
    <View style={{ flex: 1, gap: 4 }}>
      <Text
        style={ui.title}
        accessibilityRole={onDetails ? undefined : "header"}
      >
        {device.name}
      </Text>
      <Text style={ui.muted}>{description}</Text>
    </View>
  );
  const art =
    device.kind === "fountain"
      ? require("../assets/petlibro-dockstream-2-black.png")
      : device.kind === "camera-feeder"
        ? require("../assets/petlibro-granary-camera.png")
        : device.model === "PLAF103"
          ? require("../assets/petlibro-granary-white.png")
          : null;
  return (
    <View
      style={ui.card}
      onLayout={
        mode
          ? ({ nativeEvent }) =>
              previews.measure(device.id, { cardTop: nativeEvent.layout.y })
          : undefined
      }
    >
      {onDetails ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={
            tr("Open") + " " + device.name + " details, " + description
          }
          onPress={onDetails}
          style={({ pressed }) => [
            ui.row,
            { minHeight: 48, opacity: pressed ? 0.72 : 1 },
          ]}
        >
          {!mode && art && (
            <Image
              source={art}
              accessible={false}
              resizeMode="contain"
              style={{ width: 64, height: 72 }}
            />
          )}
          {title}
          <ChevronRight size={22} color="#245643" />
        </Pressable>
      ) : (
        <View style={ui.row}>
          {title}
          {!mode && art && (
            <Image
              source={art}
              accessible={false}
              resizeMode="contain"
              style={{ width: 74, height: 80 }}
            />
          )}
        </View>
      )}
      {mode && (
        <CameraPreview
          key={mode + revision}
          device={device}
          visible={previews.visible.includes(device.id)}
          onLayout={({ nativeEvent }) => {
            const { y, height } = nativeEvent.layout;
            previews.measure(device.id, { offset: y, height });
          }}
          onOpen={() => onOpenCamera(device)}
        />
      )}
      {!!status && <Text style={ui.muted}>{status}</Text>}
      {device.kind === "fountain" && device.enabled && (
        <Fountain device={device} resource={readings} formats={formats} />
      )}
    </View>
  );
}
