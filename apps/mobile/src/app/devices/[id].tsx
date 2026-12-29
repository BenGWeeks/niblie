import { useTranslate } from "../../language";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  Switch,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { ArrowLeft } from "lucide-react-native";
import App from "../../../App";
import { request, type Device } from "../../api";
import { validDay } from "../../calendar";
import { useDateFormats } from "../../dates";
import { Segments } from "../../DayControls";
import { DaySection } from "../../DaySection";
import {
  DeviceCard,
  useCameraPreviews,
  useFountainReadings,
} from "../../DeviceCard";
import { deviceCapabilities, type DeviceResponse } from "../../device-display";
import { ManualFeed } from "../../ManualFeed";
import { useResource, useSubmission } from "../../resource";
import { SavedSchedule } from "../../SavedSchedule";
import { Action, RequestState, ui } from "../../ui";

function CameraRecording({
  device,
  onSaved,
}: {
  device: Device;
  onSaved: () => Promise<void>;
}) {
  const tr = useTranslate();

  const current = device.recordMotion
    ? "motion"
    : device.recordSightings
      ? "animals"
      : "off";
  const [mode, setMode] = useState<"off" | "animals" | "motion">(current);
  const animals = useResource<{ pets: { id: string; name: string }[] }>(
    device.routineRule !== undefined && mode !== "off" ? "/api/v1/pets" : null,
  );
  const [group, setGroup] = useState(!!device.routineRule);
  const [selected, setSelected] = useState(device.routineRule?.petIds ?? []);
  const [minutes, setMinutes] = useState<15 | 30 | 60>(
    device.routineRule?.minutes ?? 30,
  );
  const ids = selected.filter((id) =>
    animals.data?.pets.some((p) => p.id === id),
  );
  const rule = group && mode !== "off" ? { petIds: ids, minutes } : null;
  const changed =
    !!animals.data &&
    (rule?.minutes !== device.routineRule?.minutes ||
      rule?.petIds.length !==
        device.routineRule?.petIds.filter((id) =>
          animals.data?.pets.some((p) => p.id === id),
        ).length ||
      !!rule?.petIds.some((id) => !device.routineRule?.petIds.includes(id)));
  const { busy, begin, finish } = useSubmission();
  const [error, setError] = useState("");
  async function save() {
    if (!begin()) return;
    setError("");
    try {
      await request("/api/v1/devices/" + encodeURIComponent(device.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordSightings: mode !== "off",
          recordMotion: mode === "motion",
          ...(changed ? { routineRule: rule } : {}),
        }),
      });
      await onSaved();
    } catch {
      setError(tr("Couldn’t save recording settings. Please try again."));
    } finally {
      finish();
    }
  }
  return (
    <View style={ui.card}>
      <Text style={ui.title}>{tr("Save moments")}</Text>
      <Segments
        options={[
          [
            "off",
            device.recordedPreview ? tr("Preview only") : tr("Live only"),
          ],
          ["animals", tr("Animals")],
          ["motion", tr("All motion")],
        ]}
        value={mode}
        onSelect={(value) => {
          if (!busy) {
            setMode(value);
            setError("");
          }
        }}
        label={tr("Camera recording")}
      />
      <Text style={ui.muted}>
        {mode === "off"
          ? tr("Only show the camera when you open it. No new clips are saved.")
          : mode === "animals"
            ? tr(
                "Check images in the background and save short, silent clips of animal sightings.",
              )
            : tr(
                "Check images in the background and save animal sightings and other movement, including people and vehicles. Clips are silent.",
              )}
      </Text>
      {mode !== "off" && (
        <Text style={ui.muted}>
          {tr("Frequent camera checks can drain a battery-powered camera.")}
        </Text>
      )}
      {mode !== "off" && !!animals.data?.pets.length && (
        <>
          <View style={ui.row}>
            <Text style={ui.title}>{tr("Group routine clips")}</Text>
            <Switch
              accessibilityLabel={tr("Group routine clips")}
              value={group}
              onValueChange={setGroup}
              disabled={busy}
            />
          </View>
          {group && (
            <>
              <Text style={ui.muted}>
                {tr(
                  "Show one clip per interval and mute alerts for selected animals and unidentified activity. Other recognised animals stay visible.",
                )}
              </Text>
              <Text style={ui.title}>{tr("Regular animals")}</Text>
              {animals.data.pets.map((p) => (
                <View key={p.id} style={ui.row}>
                  <Text style={ui.link}>{p.name}</Text>
                  <Switch
                    accessibilityLabel={p.name}
                    value={selected.includes(p.id)}
                    disabled={busy}
                    onValueChange={(v) =>
                      setSelected(
                        v
                          ? [...selected, p.id]
                          : selected.filter((id) => id !== p.id),
                      )
                    }
                  />
                </View>
              ))}
              <Segments
                options={([15, 30, 60] as const).map(
                  (n) => [n, tr("{0} min", n)] as const,
                )}
                label={tr("Interval")}
                value={minutes}
                onSelect={setMinutes}
              />
              <Text style={ui.muted}>
                {tr(
                  "New clips matching only these animals expire after 48 hours unless kept or reviewed. Household limits still apply.",
                )}
              </Text>
            </>
          )}
        </>
      )}
      {!!error && (
        <Text style={ui.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {(current !== mode || changed) && (
        <Action
          primary
          title={busy ? tr("Saving…") : tr("Save recording settings")}
          disabled={busy || !!(changed && rule && !ids.length)}
          onPress={() => void save()}
        />
      )}
    </View>
  );
}

export default function DeviceRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <App view="devices">
      {(onOpenCamera) => (
        <DevicePage id={id} key={id} onOpenCamera={onOpenCamera} />
      )}
    </App>
  );
}

function DevicePage({
  id,
  onOpenCamera,
}: {
  id: string;
  onOpenCamera: (device: Device) => void;
}) {
  const tr = useTranslate();

  const router = useRouter();
  const formats = useDateFormats();
  const link = useLocalSearchParams<{ date?: string; moment?: string }>();
  const date =
    typeof link.date === "string" &&
    validDay(link.date) &&
    link.date <= formats.today
      ? link.date
      : undefined;
  const moment =
    date && typeof link.moment === "string" && link.moment.length <= 128
      ? link.moment
      : undefined;
  const previews = useCameraPreviews();
  const validId = typeof id === "string" && !!id && id !== "." && id !== "..";
  const resource = useResource<DeviceResponse>(
    validId ? "/api/v1/devices/" + encodeURIComponent(id) : null,
  );
  const { device, details, canManage } = resource.data ?? {};
  const readings = useFountainReadings(
    device?.kind === "fountain" && !!device.enabled,
  );
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const capabilities = device && deviceCapabilities(device, canManage === true);
  const report = details?.latestFeed;
  const back = () =>
    router.canGoBack() ? router.back() : router.replace("/devices");
  async function refresh() {
    setRefreshing(true);
    setRevision((v) => v + 1);
    try {
      await Promise.all([
        resource.refresh(),
        readings.refresh(),
        formats.refresh(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      <View
        style={{
          paddingHorizontal: 16,
          borderBottomColor: "#dce3d9",
          borderBottomWidth: 1,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("Go back")}
          onPress={back}
          style={({ pressed }) => [
            ui.row,
            {
              minHeight: 48,
              opacity: pressed ? 0.72 : 1,
              alignSelf: "flex-start",
            },
          ]}
        >
          <ArrowLeft size={20} color="#245643" />
          <Text style={ui.link}>
            {router.canGoBack() ? tr("Back") : tr("Devices")}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        {...previews.scrollProps}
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
            onRefresh={() => void refresh()}
            tintColor="#346550"
          />
        }
      >
        {!validId && (
          <Text style={ui.error}>{tr("This device link is incomplete.")}</Text>
        )}
        <RequestState resource={resource} name="device details" />
        {!!formats.error && (
          <Text style={ui.error}>
            {tr("Date settings unavailable. Using")} {formats.timeZone}.
          </Text>
        )}
        {device && details && capabilities && (
          <>
            <DeviceCard
              device={device}
              formats={formats}
              readings={readings}
              previews={previews}
              revision={revision}
              onOpenCamera={onOpenCamera}
            />
            {canManage &&
              device.enabled &&
              device.homeAssistantEntityId &&
              device.recordMotion !== undefined && (
                <CameraRecording
                  device={device}
                  key={
                    String(device.recordSightings) +
                    String(device.recordMotion) +
                    JSON.stringify(device.routineRule)
                  }
                  onSaved={resource.refresh}
                />
              )}
            {capabilities.feeder && (
              <View style={ui.card}>
                {report && (
                  <View>
                    <Text style={ui.title}>{tr("Latest feed report")}</Text>
                    <Text
                      style={report.status === "failed" ? ui.error : ui.link}
                    >
                      {report.output?.summary ??
                        formats.wallTime(report.time) +
                          (report.status === "failed"
                            ? " " + tr("feed reported failed")
                            : " " + tr("feed reported successful"))}
                    </Text>
                    <Text style={ui.muted}>
                      {report.capturedAt
                        ? (report.output
                            ? tr("Reported") + " "
                            : tr("Last checked") + " ") +
                          formats.dateTime(report.capturedAt)
                        : tr("Report time unknown")}
                    </Text>
                  </View>
                )}
                <SavedSchedule snapshot={details} formats={formats} />
                {capabilities.manual && (
                  <ManualFeed
                    deviceId={device.id}
                    formats={formats}
                    onUpdate={() => {
                      setRevision((v) => v + 1);
                      void resource.refresh();
                    }}
                  />
                )}
                {!!capabilities.note && (
                  <Text style={ui.muted}>{capabilities.note}</Text>
                )}
              </View>
            )}
            {formats.ready && (capabilities.camera || capabilities.feeder) && (
              <DaySection
                key={[device.id, date, moment].join("/")}
                initialDay={date}
                initialMomentId={moment}
                device={device}
                formats={formats}
                feedingPlans={details.feedingPlans}
                revision={revision}
              />
            )}
            {(details.firmware ||
              details.hardwareVersion ||
              details.online != null) && (
              <View style={ui.card}>
                <Text style={ui.title}>{tr("Device information")}</Text>
                {details.online != null && (
                  <Text style={ui.muted}>
                    {tr("Last reported")}{" "}
                    {details.online ? tr("online") : tr("offline")} ·{" "}
                    {details.capturedAt
                      ? formats.dateTime(details.capturedAt)
                      : tr("Time unknown")}
                  </Text>
                )}
                {!!details.firmware && (
                  <Text style={ui.muted}>
                    {tr("Firmware ·")} {details.firmware}
                  </Text>
                )}
                {!!details.hardwareVersion && (
                  <Text style={ui.muted}>
                    {tr("Hardware ·")} {details.hardwareVersion}
                  </Text>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </>
  );
}
