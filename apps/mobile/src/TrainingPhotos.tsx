import { useEffect, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { request } from "./api";
import { AnimalPhoto } from "./AnimalPhoto";
import { useResource, useSubmission } from "./resource";
import { Action, RequestState, ui, WebLink } from "./ui";

type Photo = { id: string; approved: boolean };
type Failed = { asset: ImagePicker.ImagePickerAsset; error: string };

export function TrainingPhotos({
  petId,
  name,
}: {
  petId: string;
  name: string;
}) {
  const path = "/api/v1/pets/" + petId + "/references";
  const photos = useResource<{ photos: Photo[] }>(path);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const { busy, begin, finish } = useSubmission();
  const [limit, setLimit] = useState(4);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function upload(retry?: ImagePicker.ImagePickerAsset[]) {
    if (!begin()) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    try {
      let assets = retry;
      if (!assets) {
        const chosen = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          allowsEditing: false,
          quality: 1,
          selectionLimit: 20,
        });
        if (chosen.canceled) return;
        assets = chosen.assets;
      }
      const failures: Failed[] = [];
      for (const [index, asset] of assets.entries()) {
        if (controller.signal.aborted) return;
        setProgress("Saving " + (index + 1) + " of " + assets.length + "…");
        try {
          if ((asset.fileSize ?? 0) > 16 * 1024 * 1024)
            throw Error("Choose a smaller photo, up to 16 MB.");
          const form = new FormData();
          form.append("photo", {
            uri: asset.uri,
            name: asset.fileName ?? "animal.jpg",
            type: asset.mimeType ?? "image/jpeg",
          } as unknown as Blob);
          const response = await request<{ id: string }>(path, {
            method: "POST",
            body: form,
            signal: controller.signal,
          });
          if (!response.id) throw Error("Upload could not be confirmed.");
        } catch (e) {
          failures.push({
            asset,
            error: e instanceof Error ? e.message : "Couldn’t save this photo.",
          });
        }
      }
      if (controller.signal.aborted) return;
      const count = assets.length - failures.length;
      setProgress(
        count +
          " saved. " +
          (count ? "Review and approve the new photos below." : ""),
      );
      setFailed((current) => [
        ...current.filter((item) => !assets.includes(item.asset)),
        ...failures,
      ]);
      await photos.refresh();
    } catch {
      setError(
        "Couldn’t open your library. Check photo permissions and try again.",
      );
    } finally {
      if (!controller.signal.aborted) finish();
    }
  }
  async function approve(photo: Photo) {
    if (!begin()) return;
    setError("");
    try {
      const result = await request<{ saved: boolean }>(path + "/" + photo.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: !photo.approved }),
      });
      if (!result.saved) throw Error("Approval wasn’t saved.");
      setProgress(
        photo.approved
          ? "Approval removed."
          : "Photo approved for recognition.",
      );
      await photos.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save approval.");
    } finally {
      finish();
    }
  }
  const list = photos.data?.photos;
  const pending = list?.filter((p) => !p.approved);
  return (
    <View style={ui.card}>
      <Text style={ui.title}>Training photos</Text>
      <Text style={ui.muted}>
        Approve clear photos of {name} alone to help recognition. Up to 20 at
        once, 16 MB each.
      </Text>
      <Action
        title={"Add training photos for " + name}
        disabled={busy}
        primary
        onPress={() => void upload()}
      />
      {!!progress && (
        <Text accessibilityLiveRegion="polite" style={ui.link}>
          {progress}
        </Text>
      )}
      {failed.map(({ asset, error }, index) => (
        <View style={ui.stack} key={asset.uri + index}>
          <Image
            source={{ uri: asset.uri }}
            style={{ width: 100, height: 86 }}
            resizeMode="contain"
            accessibilityLabel={"Unsent photo " + (index + 1)}
          />
          <Text style={ui.error}>
            {asset.fileName || "Photo " + (index + 1)} · {error}
          </Text>
          <Action
            title="Retry this photo"
            disabled={busy}
            onPress={() => void upload([asset])}
          />
        </View>
      ))}
      {failed.length > 1 && (
        <Action
          title="Retry failed photos"
          disabled={busy}
          onPress={() => void upload(failed.map((f) => f.asset))}
        />
      )}
      {!!failed.length && (
        <Action
          title="Dismiss failed uploads"
          disabled={busy}
          onPress={() => setFailed([])}
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      <RequestState resource={photos} name="training photos" />
      {list && pending && (
        <>
          <Text style={ui.muted}>
            {list.length - pending.length} approved · {pending.length} awaiting
            approval
          </Text>
          {[...pending, ...list.filter((p) => p.approved)]
            .slice(0, limit)
            .map((photo, index) => (
              <Reference
                key={photo.id}
                path={path + "/" + photo.id}
                photo={photo}
                index={index}
                busy={busy}
                approve={() => void approve(photo)}
              />
            ))}
          {list.length > limit && (
            <Action
              title="Show more photos"
              onPress={() => setLimit((v) => v + 4)}
            />
          )}
        </>
      )}
      <WebLink
        title="Manage photo library on the web"
        path={"/app/pets/" + petId}
      />
    </View>
  );
}

function Reference({
  path,
  photo,
  index,
  busy,
  approve,
}: {
  path: string;
  photo: Photo;
  index: number;
  busy: boolean;
  approve: () => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={ui.stack}>
      <AnimalPhoto
        label={"Training photo " + (index + 1)}
        path={path}
        onReady={() => setVisible(true)}
        onFailure={() => setVisible(false)}
        style={{ width: "100%", height: 175 }}
      />
      <Action
        title={
          photo.approved
            ? "Approved · remove approval"
            : "Approve for recognition"
        }
        disabled={busy || !visible}
        onPress={approve}
      />
    </View>
  );
}
