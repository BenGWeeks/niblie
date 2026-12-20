import { useTranslate } from "./language";
import { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  Text,
  type ImageStyle,
  type StyleProp,
  View,
} from "react-native";
import { API_URL, getAuthClient } from "./api";
import { SafeAreaView } from "react-native-safe-area-context";
import { Maximize2 } from "lucide-react-native";
import { Action, ui } from "./ui";

export function useMediaCookie() {
  const [cookie, setCookie] = useState<string>();
  useEffect(() => {
    let active = true;
    void getAuthClient()
      .getCookie()
      .then((value) => {
        if (active) setCookie(value);
      })
      .catch(() => {
        if (active) setCookie("");
      });
    return () => {
      active = false;
    };
  }, []);
  return cookie;
}
export function AnimalPhoto({
  path,
  label,
  style,
  compact = false,
  resizeMode = compact ? "cover" : "contain",
  fadeDuration,
  onFailure,
  onReady,
  onAspect,
}: {
  path: string;
  label: string;
  compact?: boolean;
  resizeMode?: "cover" | "contain" | "stretch";
  fadeDuration?: number;
  style: StyleProp<ImageStyle>;
  onFailure?: () => void;
  onReady?: () => void;
  onAspect?: (aspect: number) => void;
}) {
  const tr = useTranslate();

  const [failed, setFailed] = useState(false);
  const cookie = useMediaCookie();
  if (failed || cookie === "")
    return compact ? (
      <View
        style={[style, { backgroundColor: "#e4ecde" }]}
        accessibilityLabel={tr("Preview unavailable")}
      />
    ) : (
      <View style={{ padding: 16, backgroundColor: "#faf9f5" }}>
        <Text style={ui.muted}>{tr("Preview unavailable")}</Text>
      </View>
    );
  if (!cookie) return <View style={style} />;
  function loadFailed() {
    setFailed(true);
    onFailure?.();
  }
  return (
    <Image
      source={{
        uri: API_URL + path,
        headers: { Cookie: cookie },
        cache: "reload",
      }}
      style={style}
      fadeDuration={fadeDuration}
      resizeMode={resizeMode}
      accessibilityLabel={label}
      onLoad={({ nativeEvent: { source } }) => {
        if (onAspect) {
          if (!(source?.width > 0 && source?.height > 0)) return loadFailed();
          const aspect = source.width / source.height;
          if (!Number.isFinite(aspect) || aspect <= 0) return loadFailed();
          onAspect(aspect);
        }
        onReady?.();
      }}
      onError={loadFailed}
    />
  );
}

export function PetPortrait({ path, label }: { path: string; label: string }) {
  const tr = useTranslate();

  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("View full photo of") + " " + label}
        style={{ borderRadius: 16, overflow: "hidden" }}
        onPress={() => setOpen(true)}
      >
        <AnimalPhoto
          path={path}
          label={label}
          resizeMode="cover"
          style={{ width: "100%", aspectRatio: 4 / 3 }}
        />
        <View
          style={{
            position: "absolute",
            right: 10,
            bottom: 10,
            padding: 10,
            backgroundColor: "rgba(0,0,0,0.58)",
            borderRadius: 20,
          }}
        >
          <Maximize2 size={18} color="#fff" />
        </View>
      </Pressable>
      {open && (
        <Modal
          visible
          animationType="fade"
          onRequestClose={() => setOpen(false)}
          supportedOrientations={["portrait", "landscape"]}
        >
          <SafeAreaView
            style={{
              flex: 1,
              backgroundColor: "#101916",
              padding: 12,
              gap: 12,
            }}
          >
            <AnimalPhoto
              path={path}
              label={label}
              style={{ width: "100%", flex: 1 }}
            />
            <Action title={tr("Close photo")} onPress={() => setOpen(false)} />
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
