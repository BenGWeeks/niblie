import { useRef, useState, type ReactNode } from "react";
import { useRouter, useLocalSearchParams } from "expo-router";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type LayoutChangeEvent,
} from "react-native";
import type { Device, Pet, Recording } from "./api";
import { useResource } from "./resource";
import { Action, RequestState, ui, WebLink } from "./ui";
import { useDateFormats } from "./dates";
import { AnimalPhoto } from "./AnimalPhoto";
import { CameraPreview } from "./CameraView";
import { visiblePreviews, type PreviewLayout } from "./camera-visibility";
import { ManualFeed } from "./ManualFeed";
import { SavedSchedule } from "./SavedSchedule";
import { FeedingAlerts } from "./FeedingAlerts";
import { Moments } from "./Moments";
import { cameraMode } from "./labels";

import { Navigation, tabs, type Tab } from "./navigation";
import { DaySection } from "./DaySection";
import { dayPath } from "./day-activity";
import { ServerSettings } from "./ServerSettings";
import { validDay } from "./calendar";

function useCameraPreviews() {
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

export function Dashboard({
  view,
  home,
  onRefresh,
  onOpenCamera,
  signOut,
}: {
  view: Tab;
  home: { name: string; role: string };
  onRefresh: () => Promise<void>;
  onOpenCamera: (device: Device) => void;
  signOut: ReactNode;
}) {
  const router = useRouter();
  const formats = useDateFormats();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const previews = useCameraPreviews();
  const [allDates, setAllDates] = useState(false);
  const trainingDay =
    view === "training" && !allDates && date && validDay(date) ? date : null;
  const canEdit = home.role
    .split(",")
    .some((r) => ["owner", "admin", "editor"].includes(r));
  const pets = useResource<{ pets: Pet[] }>(
    view === "pets" ||
      view === "moments" ||
      (view === "training" && canEdit && !trainingDay)
      ? "/api/v1/pets"
      : null,
  );
  const devices = useResource<{ devices: Device[] }>(
    view === "devices" ? "/api/v1/devices" : null,
  );
  const clips = useResource<{ recordings: Recording[] }>(
    view === "moments" ? "/api/v1/recordings" : null,
  );
  const suggestions = useResource<{ recordings: Recording[]; pets?: Pet[] }>(
    view !== "training" || !canEdit || !formats.ready
      ? null
      : trainingDay
        ? dayPath(trainingDay, formats.timeZone)
        : "/api/v1/recordings?suggestions=1",
  );
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [feedUpdates, setFeedUpdates] = useState(0);
  async function reload() {
    setRefreshing(true);
    setRevision((v) => v + 1);
    try {
      await Promise.all([
        onRefresh(),
        formats.refresh(),
        pets.refresh(),
        devices.refresh(),
        clips.refresh(),
        suggestions.refresh(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }
  const animals = pets.data?.pets,
    items = devices.data?.devices;
  const reviewPets = trainingDay ? suggestions.data?.pets : animals;
  return (
    <>
      <ScrollView
        {...(view === "devices" ? previews.scrollProps : {})}
        contentContainerStyle={{
          padding: 14,
          gap: 14,
          width: "100%",
          maxWidth: 710,
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload()}
            tintColor="#346550"
          />
        }
      >
        {view !== "home" && (
          <Text accessibilityRole="header" style={styles.heading}>
            {tabs.find((t) => t.key === view)?.label ?? "Moments"}
          </Text>
        )}
        {!!formats.error && (
          <Text style={ui.error}>
            Date settings unavailable. Using {formats.timeZone}.
          </Text>
        )}
        {view === "home" && (
          <>
            <FeedingAlerts formats={formats} revision={revision} />
            <DaySection formats={formats} revision={revision} />
            <Action
              title="Browse recent moments"
              onPress={() => router.push("/moments")}
            />
          </>
        )}
        {view === "devices" && (
          <>
            <FeedingAlerts
              formats={formats}
              revision={revision + feedUpdates}
            />
            <RequestState resource={devices} name="devices" />
            {items?.map((d) => {
              const mode = cameraMode(d);
              const controlNote = d.localFeeding?.note;
              // Older servers only exposed the model and device kind.
              const supportsFeeding =
                d.localFeeding?.supported ??
                (d.kind === "feeder" && d.model === "PLAF103");
              return (
                <View
                  key={d.id}
                  style={ui.card}
                  onLayout={
                    mode
                      ? ({ nativeEvent }) =>
                          previews.measure(d.id, {
                            cardTop: nativeEvent.layout.y,
                          })
                      : undefined
                  }
                >
                  {mode ? (
                    <CameraPreview
                      key={mode + revision}
                      device={d}
                      visible={previews.visible.includes(d.id)}
                      onLayout={({ nativeEvent }) => {
                        const { y, height } = nativeEvent.layout;
                        previews.measure(d.id, { offset: y, height });
                      }}
                      onOpen={() => onOpenCamera(d)}
                    />
                  ) : d.kind === "camera" ? (
                    <View style={styles.device}>
                      <Text style={ui.title}>Camera</Text>
                      <Text style={ui.muted}>
                        {d.homeAssistantEntityId ? "Home Assistant" : d.model}
                      </Text>
                    </View>
                  ) : d.kind === "fountain" ||
                    d.kind === "camera-feeder" ||
                    d.model === "PLAF103" ? (
                    <Image
                      source={
                        d.kind === "fountain"
                          ? require("../assets/petlibro-dockstream-2-black.png")
                          : d.kind === "camera-feeder"
                            ? require("../assets/petlibro-granary-camera.png")
                            : require("../assets/petlibro-granary-white.png")
                      }
                      style={{ height: 184, width: "100%" }}
                      resizeMode="contain"
                      accessible={false}
                    />
                  ) : null}
                  <Text style={ui.title}>{d.name}</Text>
                  <Text style={ui.muted}>
                    {[
                      d.location,
                      d.model,
                      d.enabled === false
                        ? "Disabled"
                        : !mode && d.kind.includes("camera")
                          ? "Camera not configured"
                          : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "At home"}
                  </Text>
                  {d.kind.includes("camera") && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: deviceId === d.id }}
                      style={ui.action}
                      onPress={() =>
                        setDeviceId(deviceId === d.id ? null : d.id)
                      }
                    >
                      <Text style={ui.actionText}>
                        {deviceId === d.id
                          ? "Close activity"
                          : "View daily activity"}
                      </Text>
                    </Pressable>
                  )}
                  {deviceId === d.id && (
                    <DaySection
                      formats={formats}
                      revision={revision}
                      device={d}
                    />
                  )}
                  {controlNote && <Text style={ui.muted}>{controlNote}</Text>}
                  {supportsFeeding &&
                    home.role
                      .split(",")
                      .some((role) => role === "owner" || role === "admin") && (
                      <ManualFeed
                        key={revision}
                        deviceId={d.id}
                        formats={formats}
                        onUpdate={() => setFeedUpdates((v) => v + 1)}
                      />
                    )}
                  {d.kind.includes("feeder") && (
                    <SavedSchedule
                      key={"schedule-" + revision}
                      deviceId={d.id}
                      formats={formats}
                    />
                  )}
                  <WebLink
                    title="Device details"
                    path={"/app/devices/" + d.id}
                  />
                </View>
              );
            })}
            {items?.length === 0 && (
              <>
                <Text style={ui.muted}>
                  No devices yet. A household admin can connect a feeder,
                  fountain or camera.
                </Text>
                <WebLink title="Open device settings" path="/app/devices" />
              </>
            )}
          </>
        )}
        <RequestState resource={pets} name="pets" />
        {view === "pets" && (
          <>
            {animals?.map((p) => (
              <View style={ui.card} key={p.id}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={"Open " + p.name + "’s profile"}
                  onPress={() => router.push("/animals/" + p.id)}
                  style={ui.stack}
                >
                  <View style={{ ...styles.device, backgroundColor: p.color }}>
                    {p.photoFilename ? (
                      <AnimalPhoto
                        path={"/api/v1/pets/" + p.id + "/photo"}
                        label={p.name}
                        style={{ width: "100%", height: 182 }}
                      />
                    ) : (
                      <Text style={{ fontSize: 70 }}>
                        {p.species.toLowerCase() === "goat"
                          ? "🐐"
                          : p.species.toLowerCase() === "cat"
                            ? "🐈"
                            : "🐾"}
                      </Text>
                    )}
                  </View>
                  <Text style={ui.title}>{p.name}</Text>
                  <Text style={ui.muted}>
                    {[p.species, p.breed].filter(Boolean).join(" · ")}
                  </Text>
                  {!!p.notes && (
                    <Text style={ui.muted} numberOfLines={3}>
                      {p.notes}
                    </Text>
                  )}
                  {p.stats && (
                    <View style={ui.row}>
                      <Text style={ui.muted}>
                        {p.stats.galleryCount} photos
                      </Text>
                      <Text style={ui.muted}>
                        {p.stats.taggedMomentCount} tagged moments
                      </Text>
                      {p.stats.latestWeightGrams != null && (
                        <Text style={ui.muted}>
                          {p.stats.latestWeightGrams / 1000} kg
                        </Text>
                      )}
                    </View>
                  )}
                  <Text style={[ui.link, { paddingVertical: 8 }]}>
                    {canEdit
                      ? "Open profile and training photos →"
                      : "Open profile →"}
                  </Text>
                </Pressable>
              </View>
            ))}
            {animals?.length === 0 && (
              <Text style={ui.muted}>
                No pets yet. A household editor can add a profile.
              </Text>
            )}
            <WebLink
              title={
                canEdit
                  ? "Manage pets on the web"
                  : "View household pets on the web"
              }
              path="/app/pets"
            />
          </>
        )}
        {view === "moments" && (
          <>
            <Action
              title="Back to Home"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
            />
            <RequestState resource={clips} name="moments" />
            <Moments
              pets={animals ?? []}
              recordings={clips.data?.recordings}
              formats={formats}
              onSaved={clips.refresh}
            />
          </>
        )}
        {view === "training" &&
          (canEdit ? (
            <>
              {trainingDay && (
                <View style={ui.row}>
                  <Text style={ui.link}>{formats.date(trainingDay)}</Text>
                  <Action title="All dates" onPress={() => setAllDates(true)} />
                </View>
              )}
              <RequestState resource={suggestions} name="review queue" />
              {reviewPets && (
                <Moments
                  key={trainingDay ?? "all"}
                  pets={reviewPets}
                  formats={formats}
                  suggestions={suggestions.data?.recordings}
                  onSaved={suggestions.refresh}
                />
              )}
              <View style={ui.card}>
                <Text style={ui.title}>Training photos</Text>
                <Text style={ui.muted}>
                  Open a pet’s profile to add or review reference photos.
                </Text>
                <Action
                  title="Open Pets"
                  onPress={() => router.replace("/pets")}
                />
              </View>
            </>
          ) : (
            <Text style={ui.muted}>
              A household owner, admin or editor can review AI suggestions.
            </Text>
          ))}
        {view === "settings" && (
          <>
            <View style={ui.card}>
              <Text style={ui.title}>{home.name}</Text>
              <Text style={ui.muted}>Your role · {home.role}</Text>
              <WebLink
                title="Household, sharing and food"
                path="/app/settings"
              />
              <WebLink
                title="Profile, dates and time zone"
                path="/app/profile"
              />
              <Text style={ui.muted}>
                {formats.timeZone} · {formats.date(formats.today)}
              </Text>
            </View>
            <FeedingAlerts formats={formats} revision={revision} settings />
            <View style={ui.card}>
              <Text style={ui.title}>This phone</Text>
              <ServerSettings />
              {signOut}
            </View>
          </>
        )}
      </ScrollView>
      <Navigation view={view} />
    </>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 28, fontWeight: "600", color: "#253e36" },
  device: {
    minHeight: 112,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#eaf0e1",
    borderRadius: 12,
    overflow: "hidden",
  },
});
