import { languageInfo } from "../../web/src/lib/language";
import { useLanguage, useTranslate } from "./language";
import { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native";
import type { DateFormats } from "./dates";
import { moveDay } from "./calendar";
import { Action, ui } from "./ui";

export function Step({
  direction,
  label,
  onPress,
  disabled = false,
}: {
  direction: "prev" | "next";
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const Icon = direction === "prev" ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.step,
        { opacity: disabled ? 0.32 : pressed ? 0.55 : 1 },
      ]}
    >
      <Icon size={20} color="#245643" />
    </Pressable>
  );
}

export function DateNavigation({
  day,
  formats,
  onChange,
  title,
}: {
  day: string;
  formats: DateFormats;
  onChange: (day: string) => void;
  title?: string;
}) {
  const tr = useTranslate();
  const { locale } = languageInfo(useLanguage());

  const [month, setMonth] = useState<string>();
  const today = formats.currentDay();
  const here = day === today;
  const start = (month ?? day).slice(0, 7) + "-01";
  const offset = (new Date(start + "T12:00:00Z").getUTCDay() + 6) % 7;
  const monthLabel = new Date(start + "T12:00:00Z").toLocaleDateString(locale, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
  const choose = (value: string) => {
    setMonth(undefined);
    onChange(value);
  };
  return (
    <>
      {title && <Text style={ui.title}>{title}</Text>}
      <View style={styles.bar}>
        <Step
          direction="prev"
          label={tr("Previous day")}
          onPress={() => choose(moveDay(day, -1))}
        />
        <Pressable
          style={styles.date}
          onPress={() => setMonth(day)}
          accessibilityRole="button"
          accessibilityLabel={tr("Choose date,") + " " + formats.date(day)}
        >
          <CalendarDays size={19} color="#346550" />
          <Text style={[ui.link, { textAlign: "center", flexShrink: 1 }]}>
            {here ? tr("Today ·") + " " : ""}
            {formats.date(day)}
          </Text>
        </Pressable>
        <Step
          direction="next"
          label={tr("Next day")}
          disabled={here}
          onPress={() => choose(moveDay(day, 1))}
        />
      </View>
      {month && (
        <Modal
          transparent
          animationType="fade"
          onRequestClose={() => setMonth(undefined)}
        >
          <ScrollView
            style={{ backgroundColor: "#162b2588" }}
            contentContainerStyle={styles.shade}
          >
            <View
              style={[ui.card, { width: "100%", maxWidth: 420, padding: 10 }]}
            >
              <View style={styles.bar}>
                <Step
                  direction="prev"
                  label={tr("Previous month")}
                  onPress={() => setMonth(moveDay(start, -1))}
                />
                <Text style={[ui.link, { flexShrink: 1 }]}>{monthLabel}</Text>
                <Step
                  direction="next"
                  label={tr("Next month")}
                  disabled={start.slice(0, 7) === today.slice(0, 7)}
                  onPress={() => setMonth(moveDay(start, 32))}
                />
              </View>
              <View style={styles.week}>
                {[
                  tr("Mo"),
                  tr("Tu"),
                  tr("We"),
                  tr("Th"),
                  tr("Fr"),
                  tr("Sa"),
                  tr("Su"),
                ].map((label) => (
                  <Text
                    key={label}
                    style={[ui.muted, styles.cell, { textAlign: "center" }]}
                  >
                    {label}
                  </Text>
                ))}
                {Array.from({ length: 42 }, (_, i) => {
                  const value = moveDay(start, i - offset);
                  if (value.slice(0, 7) !== start.slice(0, 7))
                    return i < offset ? (
                      <View key={i} style={styles.cell} />
                    ) : null;
                  const selected = value === day;
                  return (
                    <Pressable
                      key={i}
                      accessibilityLabel={formats.date(value)}
                      accessibilityRole="button"
                      disabled={value > today}
                      accessibilityState={{ selected, disabled: value > today }}
                      onPress={() => choose(value)}
                      style={[styles.cell, styles.day, selected && ui.primary]}
                    >
                      <Text
                        style={[
                          ui.link,
                          selected && { color: "white" },
                          value > today && { opacity: 0.32 },
                        ]}
                      >
                        {Number(value.slice(-2))}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={[ui.row, { justifyContent: "flex-end" }]}>
                <Action
                  title={tr("Cancel")}
                  onPress={() => setMonth(undefined)}
                />
                <Action
                  primary
                  title={tr("Today")}
                  onPress={() => choose(today)}
                />
              </View>
            </View>
          </ScrollView>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  date: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
  },
  step: {
    width: 44,
    height: 44,
    backgroundColor: "white",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dce3d9",
    alignItems: "center",
    justifyContent: "center",
  },
  shade: {
    padding: 12,
    paddingVertical: 40,
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  week: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.285%" },
  day: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
});
