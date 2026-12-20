import { useTranslate } from "./language";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { ScheduleSnapshot } from "../../web/src/lib/manual-feed";
import type { DateFormats } from "./dates";
import { ui } from "./ui";

export function SavedSchedule({
  snapshot,
  formats,
}: {
  snapshot: ScheduleSnapshot;
  formats: DateFormats;
}) {
  const tr = useTranslate();

  const [expanded, setExpanded] = useState(false);
  const plans = snapshot.feedingPlans ?? [];
  const hasPlan = plans.length > 0 || !!snapshot.nextFeedingTime;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
        style={({ pressed }) => [
          ui.row,
          {
            minHeight: 44,
            justifyContent: "space-between",
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text style={ui.link}>
          {expanded ? tr("Hide feeding schedule") : tr("View feeding schedule")}
        </Text>
        <Text style={ui.muted}>{tr("Read only")}</Text>
      </Pressable>
      {expanded && (
        <View style={ui.stack}>
          {plans.length ? (
            plans.map((plan, index) => (
              <View key={index}>
                <Text style={ui.link}>
                  {formats.wallTime(plan.time)} · {plan.amount} {plan.unit}
                </Text>
                <Text style={ui.muted}>
                  {[
                    plan.label,
                    new Set(plan.days).size === 7
                      ? tr("Every day")
                      : plan.days.join(", "),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            ))
          ) : snapshot.nextFeedingTime ? (
            <View>
              <Text style={ui.link}>
                {tr("Last reported next feed ·")}{" "}
                {formats.wallTime(snapshot.nextFeedingTime)}
              </Text>
              {snapshot.nextFeedingQuantity != null && (
                <Text style={ui.muted}>
                  {snapshot.nextFeedingQuantity}{" "}
                  {snapshot.nextFeedingQuantity === 1
                    ? tr("portion")
                    : tr("portions")}
                  {!!snapshot.portionUnit && " · " + snapshot.portionUnit}
                </Text>
              )}
            </View>
          ) : (
            <Text style={ui.muted}>
              {tr(
                "No schedule saved in Niblie. Check the feeder’s schedule before adding a portion.",
              )}
            </Text>
          )}
          {hasPlan && (
            <Text style={ui.muted}>
              {snapshot.capturedAt
                ? tr("Saved") +
                  " " +
                  formats.dateTime(snapshot.capturedAt) +
                  ". "
                : tr("Save date unknown.") + " "}
              {tr("Check the feeder for any later changes.")}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
