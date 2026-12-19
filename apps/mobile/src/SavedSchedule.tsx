import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { ScheduleSnapshot } from "../../web/src/lib/manual-feed";
import type { DateFormats } from "./dates";
import { useResource } from "./resource";
import { RequestState, ui } from "./ui";

export function SavedSchedule({
  deviceId,
  formats,
}: {
  deviceId: string;
  formats: DateFormats;
}) {
  const [expanded, setExpanded] = useState(false);
  const resource = useResource<{ details: ScheduleSnapshot }>(
    expanded ? "/api/v1/devices/" + deviceId : null,
  );
  const snapshot = resource.data?.details;
  const plans = snapshot?.feedingPlans ?? [];
  const hasPlan = plans.length > 0 || !!snapshot?.nextFeedingTime;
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
          {expanded ? "Hide feeding schedule" : "View feeding schedule"}
        </Text>
        <Text style={ui.muted}>Read only</Text>
      </Pressable>
      {expanded && (
        <View style={ui.stack}>
          <RequestState resource={resource} name="feeding schedule" />
          {snapshot && !resource.loading && (
            <>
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
                          ? "Every day"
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
                    Last reported next feed ·{" "}
                    {formats.wallTime(snapshot.nextFeedingTime)}
                  </Text>
                  {snapshot.nextFeedingQuantity != null && (
                    <Text style={ui.muted}>
                      {snapshot.nextFeedingQuantity}{" "}
                      {snapshot.nextFeedingQuantity === 1
                        ? "portion"
                        : "portions"}
                      {!!snapshot.portionUnit && " · " + snapshot.portionUnit}
                    </Text>
                  )}
                </View>
              ) : (
                <Text style={ui.muted}>
                  No feeding schedule saved in Niblie.
                </Text>
              )}
              {hasPlan && (
                <Text style={ui.muted}>
                  {snapshot.capturedAt
                    ? "Saved " + formats.dateTime(snapshot.capturedAt) + ". "
                    : "Save date unknown. "}
                  Check the feeder for any later changes.
                </Text>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
