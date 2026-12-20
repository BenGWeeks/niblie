import { useTranslate } from "./language";
import { useState } from "react";
import Svg, { Line } from "react-native-svg";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  Activity,
  Car,
  UserRound,
  Camera,
  Film,
  PawPrint,
  Sparkles,
  Utensils,
} from "lucide-react-native";
import {
  laneMarkers,
  laneCounts,
  minuteLabel,
  ranges,
  type ActivityLane,
  type ActivityMarker,
  type ActivityRange,
  type LaneMode,
  type ActivityGroup,
} from "../../web/src/lib/activity-lanes";
import {
  eventKind,
  hasSuggestedIdentity,
} from "../../web/src/lib/moment-activity";
import { AnimalPhoto } from "./AnimalPhoto";
import type { ScheduledFeed } from "../../web/src/lib/activity-schedule";
import type { DateFormats } from "./dates";

const edge = 22;
export function LaneRows({
  rows,
  schedule,
  mode,
  range,
  formats,
  group,
  lane,
  selectLane,
  select,
}: {
  rows: ActivityLane[];
  schedule: ScheduledFeed[];
  mode: LaneMode;
  range: ActivityRange;
  formats: DateFormats;
  group: ActivityGroup | null;
  lane: string | null;
  selectLane: (id: string) => void;
  select: (lane: string, marker: ActivityMarker) => void;
}) {
  const tr = useTranslate();

  const [width, setWidth] = useState(0);
  const span = ranges[range.zoom];
  const clock = (m: number) =>
    minuteLabel(m, formats.clock === "12", span === 1440);
  const hasClips = rows.some((r) => r.moments.length > 0);
  const lanes: ActivityLane[] = hasClips
    ? rows
    : [{ id: "schedule", name: tr("Schedule"), moments: [] }];
  const ai = rows.some((r) =>
    r.moments.some((m) => hasSuggestedIdentity(m.clip)),
  );
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.name} />
        <View
          onLayout={(e) =>
            setWidth(Math.max(0, e.nativeEvent.layout.width - 2 * edge))
          }
          style={styles.scale}
        >
          <Text style={styles.tick}>{clock(range.start)}</Text>
          {width > 148 && (
            <Text style={styles.tick}>
              {clock(range.start + Math.floor(span / 2))}
            </Text>
          )}
          <Text style={styles.tick}>{clock(range.start + span)}</Text>
        </View>
      </View>
      {lanes.map((row) => {
        const { count, suggestions } = laneCounts(row);
        const Icon =
          mode === "cameras" ? Camera : row.pet ? PawPrint : Activity;
        return (
          <View key={row.id} style={[styles.row, styles.lane]}>
            <Pressable
              style={[
                styles.name,
                { minHeight: 48 },
                lane === row.id && styles.selectedName,
              ]}
              disabled={!row.moments.length}
              onPress={() => selectLane(row.id)}
              accessibilityRole={row.moments.length ? "button" : "text"}
              accessibilityState={{ selected: lane === row.id }}
              accessible
              accessibilityLabel={
                hasClips
                  ? row.name +
                    ", " +
                    tr(
                      row.pet
                        ? count === 1
                          ? "{0} confirmed sighting"
                          : "{0} confirmed sightings"
                        : count === 1
                          ? "{0} moment"
                          : "{0} moments",
                      count,
                    ) +
                    (suggestions
                      ? ", " +
                        tr(
                          suggestions === 1
                            ? "{0} AI suggestion"
                            : "{0} AI suggestions",
                          suggestions,
                        )
                      : "")
                  : row.name
              }
            >
              {hasClips &&
                (row.pet?.photoFilename ? (
                  <AnimalPhoto
                    compact
                    path={"/api/v1/pets/" + row.id + "/photo"}
                    label={row.name}
                    style={styles.avatar}
                  />
                ) : (
                  <View style={styles.avatar}>
                    <Icon size={16} color="#3e6853" />
                  </View>
                ))}
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={2}
                  style={[
                    styles.nameText,
                    !!row.moments.length && {
                      color: "#23634c",
                      textDecorationLine: "underline",
                    },
                  ]}
                >
                  {row.name}
                </Text>
                {hasClips && (
                  <>
                    <Text style={styles.tick}>
                      {row.pet ? tr("{0} confirmed", count) : count}
                    </Text>
                    {suggestions > 0 && (
                      <Text style={[styles.tick, { color: "#70479d" }]}>
                        {suggestions} {tr("AI")}
                      </Text>
                    )}
                  </>
                )}
              </View>
            </Pressable>
            <View style={styles.chart}>
              <View style={styles.line} />
              <View style={styles.guides}>
                <View style={styles.guide} />
                <View style={styles.guide} />
                <View style={styles.guide} />
              </View>
              {width > 0 && schedule.length > 0 && (
                <Svg
                  width="100%"
                  height="100%"
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                >
                  {schedule.map(({ minute }) => {
                    const x = edge + ((minute - range.start) / span) * width;
                    return (
                      <Line
                        key={minute}
                        x1={x}
                        x2={x}
                        y1="0"
                        y2="100%"
                        stroke="#98600e"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                      />
                    );
                  })}
                </Svg>
              )}
              {width > 0 &&
                laneMarkers(row.moments, range, "", width, false).map(
                  (marker) => {
                    const { clips, moment, x } = marker;
                    const guessed = clips.some(hasSuggestedIdentity);
                    const selected =
                      group?.laneId === row.id &&
                      group.clipIds.has(moment.clip.id);
                    const kind = eventKind(moment.clip);
                    const Badge =
                      kind === "feed"
                        ? Utensils
                        : kind === "animal"
                          ? PawPrint
                          : kind === "person"
                            ? UserRound
                            : kind === "vehicle"
                              ? Car
                              : Activity;
                    const tint = guessed
                      ? "#7447a9"
                      : kind === "feed"
                        ? "#885907"
                        : "#245643";
                    const stamp = formats.time(moment.clip.startedAt);
                    return (
                      <Pressable
                        key={moment.clip.id}
                        onPress={() => select(row.id, marker)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: !!selected }}
                        accessibilityLabel={
                          row.name +
                          ", " +
                          clips.length +
                          (clips.length === 1
                            ? " " + tr("moment at") + " "
                            : " " + tr("moments from") + " ") +
                          stamp +
                          ", " +
                          kind +
                          (guessed ? tr(", includes AI suggestion") : "")
                        }
                        style={({ pressed }) => [
                          styles.touch,
                          { left: x, opacity: pressed ? 0.6 : 1 },
                        ]}
                      >
                        <View
                          style={[
                            styles.badge,
                            guessed && styles.guess,
                            selected && styles.selected,
                          ]}
                        >
                          {clips.length > 1 ? (
                            <Text
                              adjustsFontSizeToFit
                              numberOfLines={1}
                              style={[
                                styles.amount,
                                { color: selected ? "white" : tint },
                              ]}
                            >
                              {clips.length}
                            </Text>
                          ) : (
                            <Badge
                              size={15}
                              color={selected ? "white" : tint}
                            />
                          )}
                          {guessed && (
                            <View style={styles.ai}>
                              <Sparkles size={10} color="white" />
                            </View>
                          )}
                        </View>
                      </Pressable>
                    );
                  },
                )}
            </View>
          </View>
        );
      })}
      {schedule.length > 0 && (
        <Text style={styles.scheduleKey}>
          {tr("Scheduled feeds ·")}{" "}
          {schedule.map(({ time }) => formats.wallTime(time)).join(" · ")}
          {tr(". Delivery unverified.")}
        </Text>
      )}
      {hasClips && (
        <View style={styles.legend}>
          <Film size={13} color="#53695b" />
          <Text style={styles.tick}>{tr("Tap to view moments")}</Text>
          {ai && (
            <>
              <Sparkles size={13} color="#7447a9" />
              <Text style={styles.tick}>{tr("AI suggestion")}</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  lane: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#dce3d9",
    minHeight: 56,
  },
  name: {
    width: "32%",
    maxWidth: 140,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  selectedName: { backgroundColor: "#e7efe2", borderRadius: 8 },
  nameText: { fontWeight: "600", fontSize: 12, color: "#253e36" },
  tick: { fontSize: 11, color: "#53695b", fontVariant: ["tabular-nums"] },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#eaf0e1",
    justifyContent: "center",
    alignItems: "center",
  },
  scale: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    paddingBottom: 6,
  },
  chart: { flex: 1, alignSelf: "stretch", justifyContent: "center" },
  guides: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: edge,
    right: edge,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  scheduleKey: { color: "#704706", lineHeight: 19, fontSize: 13, marginTop: 7 },
  guide: { backgroundColor: "#e6ebe2", width: StyleSheet.hairlineWidth },
  line: { height: 1, backgroundColor: "#e6ebe2", marginHorizontal: edge },
  touch: {
    position: "absolute",
    width: 44,
    height: 50,
    justifyContent: "center",
    alignItems: "center",
  },
  badge: {
    minWidth: 30,
    maxWidth: 42,
    height: 30,
    borderRadius: 15,
    paddingHorizontal: 6,
    backgroundColor: "#eaf0e1",
    alignItems: "center",
    justifyContent: "center",
  },
  guess: { backgroundColor: "#f3edfc", borderWidth: 1, borderColor: "#b795d9" },
  selected: { backgroundColor: "#245643", borderColor: "#245643" },
  ai: {
    position: "absolute",
    top: -6,
    right: -4,
    borderRadius: 8,
    backgroundColor: "#7447a9",
    padding: 2,
  },
  amount: { fontWeight: "700", fontSize: 13 },
  legend: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    marginTop: 6,
  },
});
