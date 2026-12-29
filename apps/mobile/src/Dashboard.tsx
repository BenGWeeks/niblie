import { MediaScrollView } from "./ZoomSurface";
import { speciesLabel, roleLabel } from "../../web/src/lib/language";
import { LanguagePicker, useTranslate } from "./language";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Device, Pet, Recording } from "./api";
import { useResource } from "./resource";
import { ArrowRight } from "lucide-react-native";
import { Action, BackLink, RequestState, ui, WebLink } from "./ui";
import { useDateFormats } from "./dates";
import { AnimalPhoto } from "./AnimalPhoto";
import {
  DeviceCard,
  useCameraPreviews,
  useFountainReadings,
} from "./DeviceCard";
import { FeedingAlerts } from "./FeedingAlerts";
import { Moments } from "./Moments";
import { suggestionsPath } from "../../web/src/lib/training-queue";

import { Navigation, tabs, type Tab } from "./navigation";
import { DaySection } from "./DaySection";
import { dayPath } from "./day-activity";
import { ServerSettings } from "./ServerSettings";
import { VersionInfo } from "./VersionInfo";
import type { Household } from "../../web/src/lib/types";
import { validDay } from "./calendar";

export function Dashboard({
  view,
  home,
  onRefresh,
  onOpenCamera,
  signOut,
}: {
  view: Tab;
  home: Household;
  onRefresh: () => Promise<void>;
  onOpenCamera: (device: Device) => void;
  signOut: ReactNode;
}) {
  const tr = useTranslate();

  const router = useRouter();
  const formats = useDateFormats();
  const { date } = useLocalSearchParams<{ date?: string }>();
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
  const [before, setBefore] = useState("");
  const suggestions = useResource<{
    recordings: Recording[];
    pets?: Pet[];
    devices?: Pick<Device, "id" | "name">[];
    waiting?: number;
  }>(
    view !== "training" || !canEdit || !formats.ready
      ? null
      : trainingDay
        ? dayPath(trainingDay, formats.timeZone)
        : suggestionsPath + before,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const readings = useFountainReadings(
    !!devices.data?.devices.some((d) => d.kind === "fountain" && d.enabled),
  );
  // A pushed detail screen can change recording settings, labels or feed checks.
  // Refresh when returning while retaining the current list and scroll position.
  const returning = useRef(false);
  const refreshDevices = devices.refresh;
  const refreshPets = pets.refresh;
  useFocusEffect(
    useCallback(() => {
      if (returning.current) {
        if (view === "devices") void refreshDevices();
        if (view === "pets") void refreshPets();
        if (view === "settings") void onRefresh();
        if (view === "devices" || view === "home")
          setRevision((value) => value + 1);
      }
      return () => {
        returning.current = true;
      };
    }, [onRefresh, refreshDevices, refreshPets, view]),
  );
  async function reload() {
    setRefreshing(true);
    setRevision((v) => v + 1);
    try {
      await Promise.all([
        onRefresh(),
        formats.refresh(),
        pets.refresh(),
        devices.refresh(),
        readings.refresh(),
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
      <MediaScrollView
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
            {tr(tabs.find((t) => t.key === view)?.label ?? "Moments")}
          </Text>
        )}
        {!!formats.error && (
          <Text style={ui.error}>
            {tr("Date settings unavailable. Using")} {formats.timeZone}.
          </Text>
        )}
        {view === "home" && (
          <>
            <FeedingAlerts formats={formats} revision={revision} />
            <DaySection formats={formats} revision={revision} />
            <Action
              title={tr("Browse recent moments")}
              onPress={() => router.push("/moments")}
            />
          </>
        )}
        {view === "devices" && (
          <>
            <FeedingAlerts formats={formats} revision={revision} />
            <RequestState resource={devices} name="devices" />
            {items?.map((device) => (
              <DeviceCard
                key={device.id}
                device={device}
                formats={formats}
                previews={previews}
                revision={revision}
                readings={readings}
                onOpenCamera={onOpenCamera}
                onDetails={() =>
                  router.push("/devices/" + encodeURIComponent(device.id))
                }
              />
            ))}
            {items?.length === 0 && (
              <>
                <Text style={ui.muted}>
                  {tr(
                    "No devices yet. A household admin can connect a feeder, fountain or camera.",
                  )}
                </Text>
                <WebLink
                  title={tr("Set up devices on the web")}
                  path="/app/devices"
                />
              </>
            )}
          </>
        )}
        <RequestState resource={pets} name="pets" />
        {view === "pets" && (
          <>
            {animals?.map((p) => (
              <View
                style={[ui.card, { padding: 0, overflow: "hidden" }]}
                key={p.id}
              >
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={tr("Open {0}'s profile", p.name)}
                  onPress={() => router.push("/animals/" + p.id)}
                >
                  <View
                    style={{ ...styles.petPhoto, backgroundColor: p.color }}
                  >
                    {p.photoFilename ? (
                      <AnimalPhoto
                        path={"/api/v1/pets/" + p.id + "/photo"}
                        label={p.name}
                        resizeMode="cover"
                        style={{ width: "100%", aspectRatio: 4 / 3 }}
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
                  <View style={[ui.stack, { padding: 16 }]}>
                    <Text style={ui.title}>{p.name}</Text>
                    <Text style={ui.muted}>
                      {[speciesLabel(p.species, tr), p.breed]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    {!!p.notes && (
                      <Text style={ui.muted} numberOfLines={3}>
                        {p.notes}
                      </Text>
                    )}
                    {p.stats && (
                      <View style={ui.row}>
                        <Text style={ui.muted}>
                          {tr(
                            p.stats.galleryCount === 1
                              ? "{0} photo"
                              : "{0} photos",
                            p.stats.galleryCount,
                          )}
                        </Text>
                        <Text style={ui.muted}>
                          {tr(
                            p.stats.taggedMomentCount === 1
                              ? "{0} tagged moment"
                              : "{0} tagged moments",
                            p.stats.taggedMomentCount,
                          )}
                        </Text>
                        {p.stats.latestWeightGrams != null && (
                          <Text style={ui.muted}>
                            {p.stats.latestWeightGrams / 1000} kg
                          </Text>
                        )}
                      </View>
                    )}
                    <View style={[ui.linkRow, { paddingVertical: 8 }]}>
                      <Text style={[ui.link, { flexShrink: 1 }]}>
                        {canEdit
                          ? tr("Open profile and training photos")
                          : tr("Open profile")}
                      </Text>
                      <ArrowRight size={19} color="#245643" />
                    </View>
                  </View>
                </Pressable>
              </View>
            ))}
            {animals?.length === 0 && (
              <Text style={ui.muted}>
                {tr("No pets yet. A household editor can add a profile.")}
              </Text>
            )}
            <WebLink
              title={
                canEdit
                  ? tr("Manage pets on the web")
                  : tr("View household pets on the web")
              }
              path="/app/pets"
            />
          </>
        )}
        {view === "moments" && (
          <>
            <BackLink
              title={tr("Back to Home")}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
            />
            <RequestState resource={clips} name="moments" />
            <Moments
              pets={animals ?? []}
              canEdit={canEdit}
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
                  <Action
                    title={tr("All dates")}
                    onPress={() => setAllDates(true)}
                  />
                </View>
              )}
              <RequestState resource={suggestions} name="review queue" />
              {reviewPets && (
                <Moments
                  key={trainingDay ?? "all"}
                  pets={reviewPets}
                  formats={formats}
                  suggestions={suggestions.data?.recordings}
                  devices={suggestions.data?.devices}
                  waiting={suggestions.data?.waiting}
                  before={before}
                  setBefore={setBefore}
                  onSaved={suggestions.refresh}
                />
              )}
              <View style={ui.card}>
                <Text style={ui.title}>{tr("Training photos")}</Text>
                <Text style={ui.muted}>
                  {tr(
                    "Open a pet’s profile to add or review reference photos.",
                  )}
                </Text>
                <Action
                  title={tr("Open Pets")}
                  onPress={() => router.replace("/pets")}
                />
              </View>
            </>
          ) : (
            <Text style={ui.muted}>
              {tr(
                "A household owner, admin or editor can review AI suggestions.",
              )}
            </Text>
          ))}
        {view === "settings" && (
          <>
            <View style={ui.card}>
              <LanguagePicker />
              <VersionInfo serverVersion={home.serverVersion} />
            </View>
            <View style={ui.card}>
              <Text style={ui.title}>{home.name}</Text>
              <Text style={ui.muted}>
                {tr("Your role ·")} {roleLabel(home.role, tr)}
              </Text>
              <Text style={ui.link}>{tr("Two-factor authentication")}</Text>
              <Text style={ui.muted}>
                {home.requireTwoFactor === false
                  ? tr("Optional")
                  : tr(
                      "Required for everyone. Each member sets up their own authenticator before they can access this household.",
                    )}
              </Text>
              <WebLink
                title={tr("Household, sharing and food")}
                path="/app/settings"
              />
              <WebLink
                title={tr("Profile, dates and time zone")}
                path="/app/profile"
              />
              <Text style={ui.muted}>
                {formats.timeZone} · {formats.date(formats.today)}
              </Text>
            </View>
            <Action
              title={tr("Notifications")}
              onPress={() => router.push("/notifications")}
            />
            <View style={ui.card}>
              <Text style={ui.title}>{tr("This phone")}</Text>
              <ServerSettings />
              {signOut}
            </View>
          </>
        )}
      </MediaScrollView>
      <Navigation view={view} />
    </>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 28, fontWeight: "600", color: "#253e36" },
  petPhoto: {
    minHeight: 112,
    justifyContent: "center",
    alignItems: "center",
  },
});
