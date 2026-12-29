import { useTranslate } from "./language";
import { useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Undo2,
  ArrowLeft,
  ChevronRight,
  CircleHelp,
  Layers,
  PawPrint,
  Play,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react-native";
import { AnimalPhoto } from "./AnimalPhoto";
import type { Pet } from "./api";
import { ui } from "./ui";

export function ReviewHeader({
  undo,
  remaining,
  skipped,
  help,
  playing,
  close,
  busy,
}: {
  undo?: () => void;
  remaining: number;
  skipped: boolean;
  help?: () => void;
  playing: boolean;
  close: () => void;
  busy: boolean;
}) {
  const tr = useTranslate();

  const { width, fontScale } = useWindowDimensions();
  const roomy = width / fontScale > 337;
  return (
    <View style={s.header}>
      {undo ? (
        <Pressable
          style={[
            s.logo,
            {
              backgroundColor: "#184d3a",
              alignItems: "center",
              justifyContent: "center",
            },
          ]}
          hitSlop={5}
          accessibilityRole="button"
          accessibilityLabel={tr("Undo")}
          onPress={undo}
        >
          <Undo2 size={20} color="white" />
        </Pressable>
      ) : (
        <Image
          accessible={false}
          source={require("../assets/niblie-cat-icon.png")}
          style={s.logo}
        />
      )}
      {width / fontScale > 298 && (
        <Text style={s.title}>{tr("AI Training")}</Text>
      )}
      <View style={s.count}>
        {roomy && <Layers size={15} color="#446559" />}
        <Text accessibilityLiveRegion="polite" style={s.number}>
          {remaining} {skipped ? tr("left") : tr("waiting")}
        </Text>
      </View>
      {help && (
        <Pressable
          style={s.hit}
          accessibilityRole="button"
          accessibilityLabel={tr("Show swipe guide")}
          disabled={busy}
          onPress={help}
        >
          <CircleHelp size={21} color="#244f3c" />
        </Pressable>
      )}
      <Pressable
        style={[s.hit, s.close]}
        accessibilityRole="button"
        accessibilityLabel={playing ? tr("Back to photo") : tr("Close")}
        disabled={busy}
        onPress={close}
      >
        {playing ? (
          <ArrowLeft size={20} color="#244f3c" />
        ) : (
          <X size={20} color="#244f3c" />
        )}
      </Pressable>
    </View>
  );
}
export function PhotoQuestion({
  pet,
  retry,
  details,
  compact,
}: {
  pet: Pet;
  retry: boolean;
  details: string;
  compact: boolean;
}) {
  const tr = useTranslate();

  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const { fontScale } = useWindowDimensions();
  const fixedTitle = !more && fontScale <= 1.24;
  const size = compact ? 48 : 58;
  const avatar = { width: size, height: size, borderRadius: size / 2 };
  return (
    <Pressable
      style={[s.question, { paddingVertical: compact ? 6 : 10 }]}
      accessibilityRole="button"
      accessibilityHint={tr("Show match score and photo details")}
      accessibilityState={{ expanded: more }}
      onPress={() => setMore((v) => !v)}
    >
      {pet.photoFilename && !failed ? (
        <AnimalPhoto
          compact
          label={pet.name}
          path={"/api/v1/pets/" + pet.id + "/photo"}
          style={avatar}
          onFailure={() => setFailed(true)}
        />
      ) : (
        <View style={[avatar, s.avatar]}>
          <Text style={ui.title}>
            {Array.from(pet.name.trim())[0]?.toUpperCase() || "?"}
          </Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Sparkles size={15} color="#78509b" />
          <Text style={s.eyebrow} numberOfLines={fixedTitle ? 1 : undefined}>
            {retry ? tr("Another suggestion") : tr("AI suggestion")}
          </Text>
        </View>
        {/* Keep the photo anchored when a longer name needs a smaller font. */}
        <View
          style={[
            fixedTitle && { height: (compact ? 29 : 33) * fontScale },
            { justifyContent: "center" },
          ]}
        >
          <Text
            numberOfLines={fixedTitle ? 2 : undefined}
            adjustsFontSizeToFit={fixedTitle}
            minimumFontScale={0.6}
            style={[
              s.q,
              { fontSize: compact ? 21 : 24, includeFontPadding: false },
            ]}
          >
            {tr("Is this")}{" "}
            <Text style={{ fontWeight: "800", color: "#176048" }}>
              {pet.name}
            </Text>
            ?
          </Text>
        </View>
        <Text style={s.sub}>{tr("Just the outlined pet in this photo.")}</Text>
        {more && <Text style={s.sub}>{details}</Text>}
      </View>
    </Pressable>
  );
}

export function PhotoControls({
  play,
  correct,
  skip,
  invalid,
  busy,
  duration,
}: {
  play: () => void;
  correct: () => void;
  skip: () => void;
  invalid: boolean;
  busy: boolean;
  duration: number;
}) {
  const tr = useTranslate();

  return (
    <View style={{ gap: 9, paddingTop: 8, paddingBottom: 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          duration === 1
            ? tr("Watch the clip, 1 second")
            : tr("Watch the clip, {0} seconds", duration)
        }
        style={s.play}
        onPress={play}
        disabled={busy}
      >
        <View style={[s.hit, s.close]}>
          <Play size={20} color="#27543f" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.dark, { fontSize: 14 }]}>
            {tr("Watch the clip ·")} {duration}s
          </Text>
          <Text style={[s.sub, { fontSize: 12 }]}>
            {tr("Other pets may appear in the video.")}
          </Text>
        </View>
        <ChevronRight size={19} color="#27543f" />
      </Pressable>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable
          style={[
            s.action,
            {
              flex: 1.55,
              backgroundColor: "#e7efe2",
              borderColor: "transparent",
              opacity: invalid ? 0.5 : 1,
            },
          ]}
          disabled={invalid || busy}
          accessibilityRole="button"
          onPress={correct}
        >
          <PawPrint color="#204c39" size={18} />
          <Text style={[s.dark, { textAlign: "center" }]}>
            {tr("Different pet")}
          </Text>
        </Pressable>
        <Pressable
          style={[s.action, { flex: 1 }]}
          accessibilityRole="button"
          onPress={skip}
          disabled={busy}
        >
          <SkipForward size={18} color="#204c39" />
          <Text style={[s.dark, { textAlign: "center" }]}>{tr("Skip")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 5,
  },
  logo: { width: 35, height: 35, borderRadius: 10, marginRight: 2 },
  title: {
    fontSize: 17,
    color: "#163e33",
    fontWeight: "700",
    letterSpacing: -0.45,
  },
  count: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
    gap: 5,
    flexShrink: 1,
  },
  number: { fontSize: 13, fontWeight: "600", color: "#446559", flexShrink: 1 },
  hit: {
    alignItems: "center",
    justifyContent: "center",
    width: 44,
    height: 44,
  },
  close: { backgroundColor: "#eaf0e5", borderRadius: 22 },
  question: { flexDirection: "row", alignItems: "center", gap: 13 },
  avatar: {
    backgroundColor: "#e6eddf",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { flexShrink: 1, fontSize: 13, fontWeight: "600", color: "#78509b" },
  q: { color: "#163e33", letterSpacing: -0.65, fontWeight: "600" },
  sub: { color: "#54695e", fontSize: 13, lineHeight: 18 },
  play: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 48 },
  dark: { fontSize: 15, color: "#204c39", flexShrink: 1, fontWeight: "600" },
  action: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderColor: "#cbdaca",
    borderWidth: 1,
    gap: 7,
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 4,
  },
});
