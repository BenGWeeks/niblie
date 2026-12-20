import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { StyleSheet, Text, View } from "react-native";
import { useTranslate } from "./language";
import { ui } from "./ui";

// Expo Go reports the host's version. Only show a build number for an
// installed Niblie binary, even when a newer JS bundle has been loaded.
const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const appVersion = isExpoGo
  ? Constants.expoConfig?.version
  : (nativeApplicationVersion ?? Constants.expoConfig?.version);
const build = !isExpoGo && nativeBuildVersion;

function VersionRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={ui.muted}>{label}</Text>
      <Text selectable style={[ui.muted, styles.value]}>
        {value}
      </Text>
    </View>
  );
}

export function VersionInfo({ serverVersion }: { serverVersion?: string }) {
  const tr = useTranslate();
  return (
    <>
      {!!appVersion && (
        <VersionRow
          label={tr("App version")}
          value={build ? tr("{0} (build {1})", appVersion, build) : appVersion}
        />
      )}
      {typeof serverVersion === "string" && !!serverVersion.trim() && (
        <VersionRow label={tr("Web app version")} value={serverVersion} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "baseline",
    columnGap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#dce3d9",
    paddingTop: 10,
  },
  value: { fontWeight: "600", fontVariant: ["tabular-nums"] },
});
