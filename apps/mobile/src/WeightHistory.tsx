import { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { languageInfo } from "../../web/src/lib/language";
import { useLanguage, useTranslate } from "./language";
import { Action, ui } from "./ui";
import type { DateFormats } from "./dates";
import { weightPath, weightPlot, type Reading } from "./weight-plot";

export function WeightHistory({
  weights,
  target,
  formats,
}: {
  weights: Reading[];
  target?: number | null;
  formats: DateFormats;
}) {
  const tr = useTranslate();
  const locale = languageInfo(useLanguage()).locale;
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const plot = weightPlot(weights, target);
  if (!plot)
    return <Text style={ui.muted}>{tr("No measured weights yet.")}</Text>;
  const kg = (grams: number) =>
    (grams / 1000).toLocaleString(locale, { maximumFractionDigits: 3 }) + " kg";
  const x = (v: number) => 6 + Math.max(0, width - 12) * v,
    y = (v: number) => 8 + v * 108;
  const day = formats.date(plot.first.measuredAt),
    latest = formats.date(plot.last.measuredAt);
  const colour = "#28664f",
    goal = "#93530b";
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 14,
          justifyContent: "space-between",
        }}
      >
        <View>
          <Text style={ui.muted}>{tr("Latest weight")}</Text>
          <Text style={{ fontSize: 21, fontWeight: "700", color: colour }}>
            {kg(plot.last.grams)}
          </Text>
        </View>
        {plot.target && (
          <View>
            <Text style={ui.muted}>{tr("Target weight")}</Text>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Svg width={22} height={4}>
                <Line
                  x1={0}
                  x2={22}
                  y1={2}
                  y2={2}
                  stroke={goal}
                  strokeDasharray="5 3"
                  strokeWidth={2}
                />
              </Svg>
              <Text style={{ fontSize: 18, fontWeight: "600", color: goal }}>
                {kg(plot.target.grams)}
              </Text>
            </View>
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View
          style={{
            height: 124,
            justifyContent: "space-between",
            alignItems: "flex-end",
          }}
        >
          <Text style={{ fontSize: 12, color: "#51635b" }}>
            {kg(plot.upper)}
          </Text>
          <Text style={{ fontSize: 12, color: "#51635b" }}>
            {kg(plot.lower)}
          </Text>
        </View>
        <View
          style={{ flex: 1, gap: 4 }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        >
          <Svg width="100%" height={124}>
            {[0, 0.5, 1].map((v) => (
              <Line
                key={v}
                x1={0}
                x2="100%"
                y1={y(v)}
                y2={y(v)}
                stroke="#dbe3de"
              />
            ))}
            {plot.target && (
              <Line
                x1={0}
                x2="100%"
                y1={y(plot.target.y)}
                y2={y(plot.target.y)}
                stroke={goal}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}
            {width > 0 && plot.points.length > 1 && (
              <Path
                d={weightPath(
                  plot.points.map((p) => ({ x: x(p.x), y: y(p.y) })),
                )}
                fill="none"
                stroke={colour}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {width > 0 &&
              plot.points.map((p) => (
                <Circle
                  key={p.id}
                  cx={x(p.x)}
                  cy={y(p.y)}
                  r={p.id === plot.last.id ? 5 : 3.5}
                  fill={colour}
                  stroke="#fff"
                  strokeWidth={1.5}
                />
              ))}
          </Svg>
          <View
            style={{
              flexDirection: "row",
              justifyContent: day === latest ? "center" : "space-between",
              flexWrap: "wrap",
            }}
          >
            {day !== latest && (
              <Text style={{ fontSize: 13, color: "#51635b" }}>{day}</Text>
            )}
            <Text style={{ fontSize: 13, color: "#51635b" }}>{latest}</Text>
          </View>
        </View>
      </View>
      {plot.points.length > 1 && (
        <Action
          title={expanded ? tr("Hide measurements") : tr("Show measurements")}
          onPress={() => setExpanded((v) => !v)}
        />
      )}
      {expanded &&
        plot.points
          .slice()
          .reverse()
          .map((p) => (
            <Text key={p.id} style={ui.muted}>
              {formats.date(p.measuredAt)} · {kg(p.grams)}
            </Text>
          ))}
    </>
  );
}
