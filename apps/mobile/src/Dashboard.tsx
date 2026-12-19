import { useState } from "react";
import { useRouter } from "expo-router";
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Device, Pet, Recording } from "./api";
import { useResource } from "./resource";
import { Action, RequestState, ui, WebLink } from "./ui";
import { useDateFormats } from "./dates";
import { AnimalPhoto } from "./AnimalPhoto";
import { CameraView } from "./CameraView";
import { ManualFeed } from "./ManualFeed";
import { SavedSchedule } from "./SavedSchedule";
import { FeedingAlerts } from "./FeedingAlerts";
import { Moments } from "./Moments";
import { cameraMode } from "./labels";

export type Tab = "home" | "animals" | "moments";
const tabs = [
  ["home", "⌂", "Home", "/"],
  ["animals", "♡", "Animals", "/animals"],
  ["moments", "▷", "Moments", "/moments"],
] as const;

export function Dashboard({
  view,
  home,
  onRefresh,
}: {
  view: Tab;
  home: { name: string; role: string };
  onRefresh: () => Promise<void>;
}) {
  const router = useRouter();
  const formats = useDateFormats();
  const pets = useResource<{ pets: Pet[] }>("/api/v1/pets");
  const devices = useResource<{ devices: Device[] }>(
    view === "home" ? "/api/v1/devices" : null,
  );
  const clips = useResource<{ recordings: Recording[] }>(
    view === "moments" ? "/api/v1/recordings" : null,
  );
  const canEdit = home.role
    .split(",")
    .some((r) => ["owner", "admin", "editor"].includes(r));
  const suggestions = useResource<{ recordings: Recording[] }>(
    view === "moments" && canEdit ? "/api/v1/recordings?suggestions=1" : null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [camera, setCamera] = useState<Device | null>(null);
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
  const cameras = items?.filter((d) => !!cameraMode(d)).length;
  return (
    <>
      <ScrollView
        contentContainerStyle={{
          padding: 18,
          gap: 16,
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
        <Text style={ui.link}>{home.name}</Text>
        <Text accessibilityRole="header" style={styles.heading}>
          {view === "home"
            ? "At a glance"
            : view === "animals"
              ? "Our animals"
              : "Moments"}
        </Text>
        {!!formats.error && (
          <Text style={ui.error}>
            Date settings unavailable. Using {formats.timeZone}.
          </Text>
        )}
        {view === "home" && (
          <>
            <FeedingAlerts formats={formats} revision={revision + feedUpdates} />
            <View style={ui.row}>
              <View style={styles.stat}>
                <Text style={styles.heading}>{animals?.length ?? "—"}</Text>
                <Text style={ui.muted}>
                  {animals?.length === 1 ? "animal" : "animals"}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.heading}>{cameras ?? "—"}</Text>
                <Text style={ui.muted}>
                  {cameras === 1 ? "camera" : "cameras"}
                </Text>
              </View>
            </View>
            <Text style={ui.title}>Around the home</Text>
            <RequestState resource={devices} name="devices" />
            {items?.map((d) => {
              const mode = cameraMode(d);
              const controlNote = d.localFeeding?.note;
              // Older servers only exposed the model and device kind.
              const supportsFeeding = d.localFeeding?.supported ??
                (d.kind === "feeder" && d.model === "PLAF103");
              return (
                <View key={d.id} style={ui.card}>
                  {mode === "snapshot" || d.kind === "camera" ? (
                    <View style={styles.device}>
                      <Text style={ui.title}>Camera</Text>
                      <Text style={ui.muted}>
                        {d.homeAssistantEntityId ? "Home Assistant" : d.model}
                      </Text>
                    </View>
                  ) : d.kind === "fountain" || d.kind === "camera-feeder" ? (
                    <Image
                      source={
                        d.kind === "fountain"
                          ? require("../assets/petlibro-dockstream-2-black.png")
                          : require("../assets/petlibro-granary-camera.png")
                      }
                      style={{ height: 142, width: "100%" }}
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
                  {mode && (
                    <Action
                      primary
                      label={
                        (mode === "live"
                          ? "Open live camera for "
                          : "Open snapshot for ") + d.name
                      }
                      title={
                        mode === "live"
                          ? "Open live camera"
                          : "View camera snapshot"
                      }
                      onPress={() => setCamera(d)}
                    />
                  )}
                  {controlNote && <Text style={ui.muted}>{controlNote}</Text>}
                  {supportsFeeding &&
                    home.role.split(",").some((role) => role === "owner" || role === "admin") && (
                      <ManualFeed
                        key={revision}
                        deviceId={d.id}
                        formats={formats}
                        onUpdate={() => setFeedUpdates((v) => v + 1)}
                      />
                    )}
                  {d.kind.includes("feeder") && (
                    <SavedSchedule key={"schedule-" + revision} deviceId={d.id} formats={formats} />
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
        <RequestState resource={pets} name="animals" />
        {view === "animals" && (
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
                  <Text style={[ui.link, { paddingVertical: 12 }]}>
                    {canEdit
                      ? "Open profile and training photos →"
                      : "Open profile →"}
                  </Text>
                </Pressable>
              </View>
            ))}
            {animals?.length === 0 && (
              <Text style={ui.muted}>
                No animals yet. A household editor can add a profile.
              </Text>
            )}
            <WebLink
              title={
                canEdit
                  ? "Manage animals on the web"
                  : "View household animals on the web"
              }
              path="/app/pets"
            />
          </>
        )}
        {view === "moments" && (
          <>
            {canEdit && (
              <RequestState resource={suggestions} name="review queue" />
            )}
            <RequestState resource={clips} name="moments" />
            <Moments
              pets={animals ?? []}
              recordings={clips.data?.recordings}
              suggestions={
                canEdit && animals ? suggestions.data?.recordings : undefined
              }
              formats={formats}
              onSaved={async () => {
                await Promise.all([clips.refresh(), suggestions.refresh()]);
              }}
            />
          </>
        )}
        <WebLink title="Account and date settings" path="/app/profile" />
      </ScrollView>
      <View style={styles.tabs}>
        {tabs.map(([key, icon, label, route]) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: view === key }}
            style={[styles.tab, view === key && styles.active]}
            onPress={() => {
              if (view !== key) router.replace(route);
            }}
          >
            <Text style={{ fontSize: 24, color: "#245643" }}>{icon}</Text>
            <Text style={[ui.muted, view === key && ui.link]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={!!camera}
        animationType="slide"
        onRequestClose={() => setCamera(null)}
      >
        {camera && (
          <CameraView device={camera} onClose={() => setCamera(null)} />
        )}
      </Modal>
    </>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 28, fontWeight: "600", color: "#253e36" },
  stat: { flex: 1, padding: 16, borderRadius: 16, backgroundColor: "#eaf0e1" },
  device: {
    minHeight: 112,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#eaf0e1",
    borderRadius: 12,
    overflow: "hidden",
  },
  tabs: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderColor: "#dce3d9",
    backgroundColor: "white",
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },
  active: { backgroundColor: "#e4ecde" },
});
