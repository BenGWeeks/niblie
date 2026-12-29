import { MediaScrollView } from "./ZoomSurface";
import { useTranslate } from "./language";
import { useState } from "react";
import {
  Modal,
  Pressable,
  Text,
  View,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Play, Sparkles } from "lucide-react-native";
import type { Recording, Pet, Device } from "./api";
import type { DateFormats } from "./dates";
import { identity } from "./labels";
import { cameraSubjects } from "../../web/src/lib/camera-events";
import { eventKind } from "../../web/src/lib/moment-activity";
import { Action, ui } from "./ui";
import { AnimalPhoto } from "./AnimalPhoto";
import { KeepClip, ClipPreview, MomentCorrection } from "./Moments";

export function MomentList({
  clips,
  pets,
  devices,
  formats,
  group,
  initialClip,
  onPlaying,
  editable,
  onSaved,
}: {
  clips: Recording[];
  pets: Pet[];
  devices: Device[];
  formats: DateFormats;
  group: boolean;
  initialClip?: Recording;
  onPlaying: (value: boolean) => void;
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const tr = useTranslate();

  const [open, setOpen] = useState(initialClip);
  const [limit, setLimit] = useState(12);
  const { width, fontScale } = useWindowDimensions();
  const names = new Map(pets.map((p) => [p.id, p]));
  const sources = new Map(devices.map((d) => [d.id, d.name]));
  function change(clip?: Recording) {
    setOpen(clip);
    onPlaying(!!clip);
  }
  return (
    <>
      <View style={styles.grid}>
        {clips.slice(0, group ? clips.length : limit).map((clip) => {
          const { ids, status } = identity(clip);
          const ai = status === "AI suggestion";
          const kind = eventKind(clip);
          const detected = cameraSubjects(clip, tr);
          const label = ids.length
            ? tr(status)
            : kind === "feed"
              ? tr("Feed window")
              : status === "Unidentified" && kind !== "animal"
                ? detected || tr("Movement")
                : tr(status);
          const showSubjects = !!detected && label !== detected;
          const title = ids
            .map((id) => names.get(id)?.name ?? tr("Unknown pet"))
            .join(", ");
          const source = sources.get(clip.deviceId) ?? tr("Previous device");
          const clock = formats.time(clip.startedAt);
          return (
            <Pressable
              key={clip.id}
              accessibilityRole="button"
              accessibilityLabel={[
                tr("Play moment"),
                clock,
                source,
                label,
                showSubjects && detected,
                title,
                clip.durationSeconds === 1
                  ? tr("1 second")
                  : tr("{0} seconds", clip.durationSeconds),
              ]
                .filter(Boolean)
                .join(", ")}
              onPress={() => change(clip)}
              style={({ pressed }) => [
                styles.clip,
                {
                  width:
                    fontScale > 1.35 || width < 340
                      ? "100%"
                      : width > 600
                        ? "32%"
                        : "48.6%",
                  opacity: pressed ? 0.74 : 1,
                },
              ]}
            >
              <View style={styles.image}>
                <AnimalPhoto
                  compact
                  path={"/api/v1/recordings/" + clip.id + "/thumbnail"}
                  label={tr("Moment preview")}
                  style={{ width: "100%", height: "100%" }}
                />
                <View style={styles.play}>
                  <Play size={13} color="#fff" fill="#fff" />
                  <Text style={{ fontSize: 11, color: "#fff" }}>
                    {clip.durationSeconds}s
                  </Text>
                </View>
              </View>
              <View style={{ gap: 3, padding: 9 }}>
                <View style={styles.line}>
                  <Text style={styles.time}>{clock}</Text>
                  {ai && <Sparkles size={13} color="#7447a9" />}
                  <Text style={[styles.meta, ai && { color: "#7447a9" }]}>
                    {label}
                  </Text>
                </View>
                {showSubjects && <Text style={styles.meta}>{detected}</Text>}
                {!!title && (
                  <View style={styles.line}>
                    {ids
                      .slice(0, 2)
                      .map((id) =>
                        names.get(id)?.photoFilename ? (
                          <AnimalPhoto
                            compact
                            key={id}
                            label={names.get(id)!.name}
                            path={"/api/v1/pets/" + id + "/photo"}
                            style={styles.photo}
                          />
                        ) : null,
                      )}
                    <Text style={[styles.time, { flexShrink: 1 }]}>
                      {title}
                    </Text>
                  </View>
                )}
                <Text style={styles.meta} numberOfLines={2}>
                  {source}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {!group && clips.length > limit && (
        <Action
          title={tr("Show more moments")}
          onPress={() => setLimit((v) => v + 12)}
        />
      )}
      {open && (
        <Modal
          animationType="slide"
          onShow={() => onPlaying(true)}
          onRequestClose={() => change()}
        >
          <SafeAreaView style={ui.page}>
            <MediaScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
              <View style={[styles.line, { justifyContent: "space-between" }]}>
                <Text style={[ui.title, { flexShrink: 1 }]}>
                  {sources.get(open.deviceId) ?? tr("Moment")}
                </Text>
                <Action title={tr("Close")} onPress={() => change()} />
              </View>
              <Text style={ui.muted}>
                {formats.dateTime(open.startedAt)} · {open.durationSeconds}s
              </Text>
              <ClipPreview clip={open} startPlaying inset={14} />
              <Text style={ui.link}>
                {[
                  tr(identity(open).status),
                  ...identity(open).ids.map((id) => names.get(id)?.name),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {!!open.recognition?.stillLabels?.length &&
                !!identity(open).confirmed.length && (
                  <Text style={ui.muted}>{tr("Reviewed in AI Training")}</Text>
                )}
              {editable && open.routineRule && open.routineMatch && (
                <KeepClip
                  clip={open}
                  onSaved={async () => {
                    change();
                    await onSaved();
                  }}
                />
              )}
              {editable && (
                <MomentCorrection
                  clip={open}
                  pets={pets}
                  onSaved={async () => {
                    change();
                    await onSaved();
                  }}
                />
              )}
            </MediaScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    rowGap: 10,
  },
  clip: {
    borderWidth: 1,
    borderRadius: 13,
    borderColor: "#dce3d9",
    backgroundColor: "white",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#152e25",
    alignItems: "center",
    justifyContent: "center",
  },
  play: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    right: 6,
    bottom: 6,
    padding: 4,
    backgroundColor: "#152e25cc",
    borderRadius: 6,
  },
  time: { color: "#253e36", fontWeight: "700", fontSize: 13 },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexWrap: "wrap",
  },
  meta: { color: "#53695b", fontSize: 12, flexShrink: 1 },
  photo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#eaf0e1",
  },
});
