import { useDateFormats } from "../../dates";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View, TextInput, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { request, type Pet, type Recording } from "../../api";
import { AnimalPhoto } from "../../AnimalPhoto";
import { TrainingPhotos } from "../../TrainingPhotos";
type Weight = { id: string; grams: number; measuredAt: string };
export default function AnimalProfile() {
  const formats = useDateFormats();
  const { id } = useLocalSearchParams<{ id: string }>(),
    router = useRouter();
  const base = `/api/v1/pets/${id}`;
  const [profile, setProfile] = useState<{ pet: Pet; canEdit: boolean }>(),
    [weights, setWeights] = useState<Weight[]>([]),
    [clips, setClips] = useState<Recording[]>([]),
    [message, setMessage] = useState("");
  const [dob, setDob] = useState(""),
    [kg, setKg] = useState(""),
    [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    let live = true;
    void Promise.all([
      request<{ pet: Pet; canEdit: boolean }>(base),
      request<{ weights: Weight[] }>(base + "/weights"),
      request<{ recordings: Recording[] }>(`/api/v1/recordings?petId=${id}`),
    ])
      .then(([p, w, c]) => {
        if (live) {
          setProfile(p);
          setDob(p.pet.dateOfBirth ?? "");
          setWeights(w.weights);
          setClips(c.recordings);
        }
      })
      .catch((e) => {
        if (live) setMessage(e.message);
      });
    return () => {
      live = false;
    };
  }, [base, id]);
  async function update(path: string, data: unknown, method = "POST") {
    setMessage("");
    try {
      await request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      setMessage("Saved.");
      if (path.endsWith("/weights"))
        setWeights((await request<{ weights: Weight[] }>(path)).weights);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    }
  }
  const input = {
    borderWidth: 1,
    borderColor: "#becbbf",
    borderRadius: 8,
    padding: 12,
    marginVertical: 8,
  };
  const button = {
    padding: 12,
    backgroundColor: "#e4ecde",
    borderRadius: 10,
    marginVertical: 8,
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#faf9f5" }}>
      <ScrollView contentContainerStyle={{ padding: 22, gap: 12 }}>
        <Pressable onPress={() => router.back()}>
          <Text>← Our animals</Text>
        </Pressable>
        <Text accessibilityRole="alert">{message}</Text>
        {profile && (
          <>
            <Text style={{ fontSize: 32, color: "#254d3e" }}>
              {profile.pet.name}
            </Text>
            <AnimalPhoto
              path={base + "/photo"}
              label={profile.pet.name}
              style={{ width: "100%", height: 230 }}
            />
            <Text>{profile.pet.notes}</Text>
            <Text>Date of birth</Text>
            <TextInput
              accessibilityLabel="Date of birth YYYY-MM-DD"
              placeholder="YYYY-MM-DD"
              value={dob}
              onChangeText={setDob}
              editable={profile.canEdit}
              style={input}
            />
            {profile.canEdit && (
              <Pressable
                style={button}
                onPress={() =>
                  void update(base, { dateOfBirth: dob || null }, "PATCH")
                }
              >
                <Text>Save birthday</Text>
              </Pressable>
            )}
            <Text style={{ fontSize: 22 }}>Weight history</Text>
            {weights.map((w) => (
              <Text key={w.id}>
                {formats.date(w.measuredAt)}: {w.grams / 1000}{" "}
                kg
              </Text>
            ))}
            {!weights.length && <Text>No measured weights yet.</Text>}
            {profile.canEdit && (
              <View>
                <TextInput
                  style={input}
                  accessibilityLabel="Weight in kilograms"
                  placeholder="Weight (kg)"
                  keyboardType="decimal-pad"
                  value={kg}
                  onChangeText={setKg}
                />
                <TextInput
                  style={input}
                  accessibilityLabel="Weight measurement date YYYY-MM-DD"
                  value={date}
                  onChangeText={setDate}
                />
                <Pressable
                  style={button}
                  onPress={() => {
                    if (
                      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
                      !Number.isFinite(new Date(date).getTime())
                    ) {
                      setMessage("Enter a valid date (YYYY-MM-DD).");
                      return;
                    }
                    void update(base + "/weights", {
                      kg: Number(kg),
                      measuredAt: new Date(date + "T00:00:00").toISOString(),
                    });
                  }}
                >
                  <Text>Add weight entry</Text>
                </Pressable>
                <TrainingPhotos petId={id} name={profile.pet.name} />
              </View>
            )}
            <Text style={{ fontSize: 22 }}>Little moments</Text>
            <Text>
              {clips.length} labelled recordings. Food eaten is not estimated.
            </Text>
            {clips.map((c) => (
              <View key={c.id} style={button}>
                <Text>
                  {formats.dateTime(c.startedAt)} · {c.durationSeconds}
                  s
                </Text>
                {profile.canEdit && (
                  <Pressable
                    onPress={() =>
                      void update(
                        `/api/v1/recordings/${c.id}`,
                        { petId: null },
                        "PATCH",
                      ).then(() =>
                        setClips((v) => v.filter((r) => r.id !== c.id)),
                      )
                    }
                  >
                    <Text>Wrong animal? Mark unidentified</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
