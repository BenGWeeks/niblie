import { useState } from "react";
import { Pressable, View, Text } from "react-native";
import { chartMax, displayRange, type Intake } from "../../web/src/lib/intake";
import { useTranslate } from "./language";
import { useResource } from "./resource";
import { ui } from "./ui";
export function IntakeChart({ base, zone }: { base: string; zone: string }) {
  const [selected, select] = useState("");
  const tr = useTranslate();
  const { data, error } = useResource<Intake>(
    base + "/intake?timeZone=" + encodeURIComponent(zone),
  );
  if (error)
    return <Text style={ui.muted}>{tr("Could not load intake.")}</Text>;
  if (!data?.days?.length) return null;
  const max = chartMax(data);
  return (
    <View style={{ gap: 10 }}>
      <Text style={ui.link}>{tr("Last 7 days · grams")}</Text>
      <View style={{ flexDirection: "row", gap: 3, marginLeft: 42 }}>
        <View
          style={{
            position: "absolute",
            right: "100%",
            top: -7,
            height: 134,
            justifyContent: "space-between",
            alignItems: "flex-end",
            width: 48,
            paddingRight: 4,
          }}
        >
          {[4, 3, 2, 1, 0].map((t) => (
            <Text key={t} style={[ui.muted, { fontSize: 10 }]}>
              {(max * t) / 4} g
            </Text>
          ))}
        </View>
        {data.days.map((d) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => select(selected === d.day ? "" : d.day)}
            key={d.day}
            accessible
            accessibilityLabel={d.day + " · " + displayRange(d) + " g"}
            style={{ flex: 1, alignItems: "center" }}
          >
            <View
              style={{
                width: "100%",
                height: 120,
                backgroundColor: "#879a9014",
                borderRadius: 4,
                alignItems: "center",
                flexDirection: "column-reverse",
              }}
            >
              {d.visits.length ? (
                d.visits.map((v, i) => (
                  <View
                    key={i}
                    style={{
                      height: (120 * v.high) / max,
                      width: "72%",
                      justifyContent: "flex-end",
                      backgroundColor: i % 2 ? "#a3bde3" : "#86c9ae",
                    }}
                  >
                    <View
                      style={{
                        height: (120 * v.low) / max,
                        backgroundColor: i % 2 ? "#34578a" : "#227058",
                      }}
                    />
                  </View>
                ))
              ) : (
                <Text style={ui.muted}>—</Text>
              )}
            </View>
            <Text style={[ui.link, { fontSize: 10 }]}>
              {d.day.slice(8)}/{d.day.slice(5, 7)}
            </Text>
            <Text style={[ui.muted, { fontSize: 11, textAlign: "center" }]}>
              {displayRange(d)}
              {d.provisional ? "*" : ""}
            </Text>
          </Pressable>
        ))}
        {data.target != null && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 120 * (1 - data.target / max),
              left: 0,
              right: 0,
              borderColor: "#bc661d",
              borderStyle: "dotted",
              borderTopWidth: 2,
            }}
          />
        )}
      </View>
      <Text style={ui.muted}>{tr("Select a day to see each visit.")}</Text>
      {data.days
        .filter((d) => d.day === selected)
        .map((d) => (
          <View key={d.day}>
            <Text style={ui.link}>{d.day}</Text>
            {d.visits.length ? (
              d.visits.map((v, i) => (
                <Text key={i} style={ui.muted}>
                  {v.time} · {displayRange(v)} g{v.provisional ? "*" : ""}
                </Text>
              ))
            ) : (
              <Text style={ui.muted}>{tr("Intake not estimated")}</Text>
            )}
          </View>
        ))}
      {data.days.some((d) => d.provisional) && (
        <Text style={ui.muted}>{tr("* Uses a provisional eating rate.")}</Text>
      )}
      {data.target != null && (
        <Text style={ui.link}>
          {tr("Daily guide")} · {data.target} g
        </Text>
      )}
      <Text style={ui.muted}>
        {tr(
          "Partial estimates only. A dash means unknown. The lighter band shows the possible range.",
        )}
      </Text>
    </View>
  );
}
