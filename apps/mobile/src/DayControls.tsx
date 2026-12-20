import { useTranslate } from "./language";
import { Pressable, Text, View, StyleSheet } from "react-native";
import {
  Film,
  PawPrint,
  Camera,
  Sparkles,
  type LucideIcon,
} from "lucide-react-native";
import { useRouter } from "expo-router";
import type { dayActivity } from "./day-activity";

export function Segments<T extends string | number>({
  options,
  value,
  onSelect,
  label,
}: {
  options: readonly (readonly [T, string, LucideIcon?])[];
  value: T;
  onSelect: (key: T) => void;
  label: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.track, options.length > 4 && { flexWrap: "wrap" }]}
    >
      {options.map(([key, name, Icon]) => {
        const chosen = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            accessibilityLabel={name}
            style={[
              styles.segment,
              options.length > 4 && { flexBasis: "33.333%" },
              chosen && styles.active,
            ]}
            onPress={() => onSelect(key)}
          >
            {Icon && <Icon size={17} color={chosen ? "white" : "#245643"} />}
            <Text style={[styles.label, chosen && { color: "white" }]}>
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DailyStats({
  stats,
  day,
  canEdit,
}: {
  stats?: ReturnType<typeof dayActivity>["stats"];
  day: string;
  canEdit: boolean;
}) {
  const tr = useTranslate();

  const router = useRouter();
  return (
    <View style={{ gap: 8 }} accessibilityState={{ busy: !stats }}>
      {(
        [
          [
            [tr("Moments"), stats?.moments, Film],
            [tr("Pets seen"), stats?.seen, PawPrint],
          ],
          [
            [tr("Active cameras"), stats?.cameras, Camera],
            [tr("AI to review"), stats?.review, Sparkles],
          ],
        ] as const
      ).map((pair, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {pair.map(([name, count, Icon]) => {
            const ai = Icon === Sparkles;
            const content = (
              <>
                <View
                  style={[styles.icon, ai && { backgroundColor: "#f3edfc" }]}
                >
                  <Icon size={18} color={ai ? "#7447a9" : "#346550"} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.caption}>{name}</Text>
                  <Text style={styles.value}>{count ?? "—"}</Text>
                </View>
              </>
            );
            return ai && canEdit && count !== undefined ? (
              <Pressable
                key={name}
                style={styles.stat}
                accessibilityRole="button"
                accessibilityLabel={tr(
                  count === 1
                    ? "Review {0} AI suggestion for this day"
                    : "Review {0} AI suggestions for this day",
                  count,
                )}
                onPress={() =>
                  router.push({ pathname: "/training", params: { date: day } })
                }
              >
                {content}
              </Pressable>
            ) : (
              <View
                key={name}
                style={styles.stat}
                accessible
                accessibilityLabel={
                  name +
                  ", " +
                  (count === undefined
                    ? tr("Loading the day…")
                    : Icon === PawPrint
                      ? tr("{0} confirmed", count)
                      : count)
                }
              >
                {content}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: 13,
    padding: 3,
    backgroundColor: "#eef2e9",
  },
  segment: {
    flex: 1,
    minHeight: 42,
    gap: 5,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    paddingHorizontal: 2,
  },
  active: { backgroundColor: "#346550" },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#2c5142",
    textAlign: "center",
    flexShrink: 1,
  },
  icon: {
    height: 34,
    width: 34,
    borderRadius: 11,
    backgroundColor: "#eaf0e1",
    alignItems: "center",
    justifyContent: "center",
  },
  stat: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e1e7dc",
    backgroundColor: "white",
  },
  caption: { fontSize: 12, color: "#506559" },
  value: {
    color: "#253e36",
    fontSize: 21,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
