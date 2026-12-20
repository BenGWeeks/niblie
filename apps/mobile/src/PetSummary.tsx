import { useTranslate } from "./language";
import { useEffect } from "react";
import { AppState, Text, View } from "react-native";
import { HeartPulse, PawPrint, Sparkles } from "lucide-react-native";
import type { DateFormats } from "./dates";
import { useResource } from "./resource";
import { RequestState, ui } from "./ui";

type Report = {
  day: string;
  summary: string;
  health: string;
  nutrition: string;
  activityHighlight: string | null;
  healthHighlight: string | null;
};

export function PetSummary({
  base,
  formats,
}: {
  base: string;
  formats: DateFormats;
}) {
  const tr = useTranslate();

  const resource = useResource<Report>(
    formats.ready
      ? base + "/summary?timeZone=" + encodeURIComponent(formats.timeZone)
      : null,
  );
  const { data, refresh } = resource;
  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [refresh]);
  if (!data)
    return <RequestState resource={resource} name="today’s summaries" />;
  const sections = [
    {
      title: tr("Daily summary"),
      Icon: PawPrint,
      body: data.summary,
      highlight: data.activityHighlight,
    },
    {
      title: tr("Health summary"),
      Icon: HeartPulse,
      body: data.health,
      highlight: data.healthHighlight,
      nutrition: data.nutrition,
    },
  ];
  return (
    <>
      {sections.map(({ title, Icon, body, highlight, nutrition }) => (
        <View key={title} style={ui.card}>
          <View style={ui.row}>
            <Icon size={18} color="#346550" />
            <Text style={ui.link}>{title}</Text>
            <Text style={ui.muted}>{formats.date(data.day)}</Text>
          </View>
          <Text style={ui.muted}>{body}</Text>
          {!!highlight && (
            <View style={{ gap: 5 }}>
              <View style={ui.row}>
                <Sparkles size={15} color="#7447a9" />
                <Text style={[ui.link, { color: "#7447a9" }]}>
                  {tr("AI highlight")}
                </Text>
              </View>
              <Text style={ui.muted}>{highlight}</Text>
            </View>
          )}
          {!!nutrition && (
            <Text style={ui.muted}>
              <Text style={{ fontWeight: "600" }}>{tr("Nutrition ·")} </Text>
              {nutrition}
            </Text>
          )}
        </View>
      ))}
    </>
  );
}
