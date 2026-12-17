import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { API_URL, authClient } from "./api";
export function TrainingPhotos({
  petId,
  name,
}: {
  petId: string;
  name: string;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function upload() {
    const chosen = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      allowsEditing: false,
      quality: 1,
      selectionLimit: 20,
    });
    if (chosen.canceled) return;
    setBusy(true);
    setMessage("");
    let count = 0;
    try {
      for (const asset of chosen.assets) {
        const form = new FormData();
        form.append("photo", {
          uri: asset.uri,
          name: asset.fileName ?? "animal.jpg",
          type: asset.mimeType ?? "image/jpeg",
        } as unknown as Blob);
        const response = await fetch(
          `${API_URL}/api/v1/pets/${petId}/references`,
          {
            method: "POST",
            headers: { Cookie: await authClient.getCookie() },
            body: form,
          },
        );
        if (!response.ok)
          throw new Error((await response.json()).error ?? "Upload failed.");
        count++;
      }
      setMessage(`${count} reference photos saved for ${name}.`);
    } catch (e) {
      setMessage(
        `${count} saved. ${e instanceof Error ? e.message : "Could not upload."}`,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void upload()}
        style={{
          padding: 12,
          borderWidth: 1,
          borderColor: "#adc3b2",
          borderRadius: 10,
        }}
      >
        <Text style={{ color: "#346550" }}>
          {busy ? "Saving photos…" : `Add training photos for ${name}`}
        </Text>
      </Pressable>
      <Text accessibilityLiveRegion="polite">{message}</Text>
    </View>
  );
}
