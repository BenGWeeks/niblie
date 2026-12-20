import { useEffect, useState } from "react";
import {
  Image,
  Text,
  type ImageStyle,
  type StyleProp,
  View,
} from "react-native";
import { API_URL, getAuthClient } from "./api";
import { ui } from "./ui";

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
  fadeDuration,
  onFailure,
  onReady,
}: {
  path: string;
  label: string;
  compact?: boolean;
  fadeDuration?: number;
  style: StyleProp<ImageStyle>;
  onFailure?: () => void;
  onReady?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const cookie = useMediaCookie();
  if (failed || cookie === "")
    return compact ? (
      <View
        style={[style, { backgroundColor: "#e4ecde" }]}
        accessibilityLabel="Preview unavailable"
      />
    ) : (
      <View style={{ padding: 16, backgroundColor: "#faf9f5" }}>
        <Text style={ui.muted}>Preview unavailable</Text>
      </View>
    );
  if (!cookie) return <View style={style} />;
  return (
    <Image
      source={{
        uri: API_URL + path,
        headers: { Cookie: cookie },
        cache: "reload",
      }}
      style={style}
      fadeDuration={fadeDuration}
      resizeMode={compact ? "cover" : "contain"}
      accessibilityLabel={label}
      onLoad={onReady}
      onError={() => {
        setFailed(true);
        onFailure?.();
      }}
    />
  );
}
