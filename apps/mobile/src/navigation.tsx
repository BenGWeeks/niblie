import { useTranslate } from "./language";
import { useRouter } from "expo-router";
import { Heart, House, Settings, Sparkles, Wifi } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

export const tabs = [
  { key: "home", Icon: House, label: "Home", path: "/" },
  { key: "devices", Icon: Wifi, label: "Devices", path: "/devices" },
  { key: "pets", Icon: Heart, label: "Pets", path: "/pets" },
  { key: "training", Icon: Sparkles, label: "AI Training", path: "/training" },
  { key: "settings", Icon: Settings, label: "Settings", path: "/settings" },
] as const;
export type Tab = (typeof tabs)[number]["key"] | "moments";

export function Navigation({ view }: { view: Tab }) {
  const tr = useTranslate();
  const router = useRouter();
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ key, Icon, label, path }) => {
        const selected = key === (view === "moments" ? "home" : view);
        return (
          <Pressable
            key={key}
            onPress={() => {
              if (key !== view) router.replace(path);
            }}
            accessibilityRole="tab"
            accessibilityLabel={tr(label)}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.tab, pressed && { opacity: 0.65 }]}
          >
            <View style={[styles.highlight, selected && styles.active]}>
              <Icon
                size={21}
                color={selected ? "#245643" : "#62756c"}
                strokeWidth={selected ? 2.3 : 1.8}
              />
            </View>
            <Text
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.label, selected && styles.selected]}
            >
              {tr(label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderColor: "#dce3d9",
    backgroundColor: "white",
    paddingVertical: 4,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 2,
  },
  highlight: {
    paddingVertical: 5,
    borderRadius: 16,
    width: "81%",
    maxWidth: 72,
    alignItems: "center",
  },
  active: { backgroundColor: "#e4ecde" },
  label: {
    fontSize: 11,
    color: "#495e53",
    textAlign: "center",
    fontWeight: "500",
  },
  selected: { color: "#245643", fontWeight: "700" },
});
