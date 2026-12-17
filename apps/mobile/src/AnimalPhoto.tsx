import { useEffect, useState } from "react";
import { Image, type ImageStyle, type StyleProp } from "react-native";
import { API_URL, authClient } from "./api";
export function AnimalPhoto({
  path,
  label,
  style,
}: {
  path: string;
  label: string;
  style: StyleProp<ImageStyle>;
}) {
  const [cookie, setCookie] = useState<string>();
  useEffect(() => {
    let active = true;
    void Promise.resolve(authClient.getCookie()).then((v) => {
      if (active) setCookie(v);
    });
    return () => {
      active = false;
    };
  }, []);
  return cookie ? (
    <Image
      source={{ uri: API_URL + path, headers: { Cookie: cookie } }}
      style={style}
      resizeMode="contain"
      accessibilityLabel={label}
    />
  ) : null;
}
