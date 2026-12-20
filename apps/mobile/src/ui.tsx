import { useTranslate } from "./language";
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ArrowLeft, ArrowUpRight } from "lucide-react-native";
import { API_URL } from "./api";

export function Action({
  title,
  onPress,
  disabled = false,
  primary = false,
  label,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        ui.action,
        primary && ui.primary,
        pressed && { opacity: 0.75 },
        disabled && { opacity: 0.6 },
      ]}
    >
      <Text style={[ui.actionText, primary && { color: "white" }]}>
        {title}
      </Text>
    </Pressable>
  );
}
export function BackLink({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        ui.linkRow,
        {
          minHeight: 48,
          alignSelf: "flex-start",
          paddingRight: 14,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <ArrowLeft size={20} color="#245643" />
      <Text style={ui.link}>{title}</Text>
    </Pressable>
  );
}
export function WebLink({ path, title }: { path: string; title: string }) {
  const tr = useTranslate();

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() =>
        void Linking.openURL(API_URL + path).catch(() =>
          Alert.alert(
            tr("Could not open your browser"),
            tr("Check your browser settings and try again."),
          ),
        )
      }
      accessibilityLabel={title}
      style={[ui.linkRow, { minHeight: 44 }]}
    >
      <Text style={[ui.link, { flexShrink: 1 }]}>{title}</Text>
      <ArrowUpRight size={18} color="#245643" />
    </Pressable>
  );
}
export function RequestState({
  resource,
  name,
}: {
  resource: { loading: boolean; error?: Error; refresh: () => Promise<void> };
  name: string;
}) {
  const tr = useTranslate();

  if (resource.loading)
    return (
      <Text accessibilityLiveRegion="polite" style={ui.muted}>
        {tr("Loading {0}…", tr(name))}
      </Text>
    );
  if (!resource.error) return null;
  return (
    <View style={ui.stack}>
      <Text accessibilityRole="alert" style={ui.error}>
        {tr("Couldn’t load {0}.", tr(name))}{" "}
        {[
          "Could not load your household.",
          "The server returned an unreadable response.",
          "Check your connection and try again.",
        ].includes(resource.error.message)
          ? tr(resource.error.message)
          : resource.error.message}
      </Text>
      <Action
        title={tr("Retry {0}", tr(name))}
        onPress={() => void resource.refresh()}
      />
    </View>
  );
}
export const ui = StyleSheet.create({
  stack: { gap: 10 },
  card: {
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#dce3d9",
  },
  title: { fontSize: 21, fontWeight: "600", color: "#253e36" },
  muted: { color: "#495e53", fontSize: 14, lineHeight: 21 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  link: { color: "#245643", fontWeight: "600", fontSize: 15 },
  action: {
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#e4ecde",
  },
  actionText: {
    fontWeight: "600",
    fontSize: 15,
    color: "#224839",
    textAlign: "center",
  },
  primary: { backgroundColor: "#346550" },
  input: {
    minHeight: 50,
    padding: 12,
    borderColor: "#728675",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "white",
    fontSize: 16,
    color: "#253e36",
  },
  error: { color: "#912c20", lineHeight: 21 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  page: { flex: 1, backgroundColor: "#faf9f5" },
});
