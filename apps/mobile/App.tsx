import { useDateFormats } from "./src/dates";
import { useCallback, useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  API_URL,
  authClient,
  request,
  type Device,
  type Pet,
  type Recording,
} from "./src/api";
import { CameraView } from "./src/CameraView";
import { AnimalPhoto } from "./src/AnimalPhoto";
import { TrainingPhotos } from "./src/TrainingPhotos";
import { ServerSettings } from "./src/ServerSettings";

export default function App({
  view = "home",
}: {
  view?: "home" | "animals" | "moments";
}) {
  const router = useRouter();
  const formats = useDateFormats();
  const { data: session, isPending } = authClient.useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secondFactor, setSecondFactor] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tab = view;
  const [pets, setPets] = useState<Pet[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [household, setHousehold] = useState("Your household");
  const [canEdit, setCanEdit] = useState(false);
  const [camera, setCamera] = useState<Device | null>(null);
  const load = useCallback(() => {
    if (!session?.user.twoFactorEnabled) return Promise.resolve();
    return Promise.all([
      request<{ name: string; role: string }>("/api/v1/household"),
      request<{ pets: Pet[] }>("/api/v1/pets"),
      request<{ devices: Device[] }>("/api/v1/devices"),
      request<{ recordings: Recording[] }>("/api/v1/recordings"),
    ])
      .then(([home, p, d, r]) => {
        setHousehold(home.name);
        setCanEdit(
          home.role.split(",").some((r) => r === "owner" || r === "admin" || r === "editor"),
        );
        setPets(p.pets);
        setDevices(d.devices);
        setRecordings(r.recordings);
        setError("");
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Could not load household.");
      })
      .finally(() => {
        setBusy(false);
      });
  }, [session?.user.twoFactorEnabled]);
  useEffect(() => {
    void load();
  }, [load]);
  async function login() {
    setError("");
    setBusy(true);
    try {
      if (secondFactor) {
        const result = await authClient.twoFactor.verifyTotp({ code });
        if (result.error) throw new Error(result.error.message);
        setSecondFactor(false);
        setPassword("");
        setCode("");
        await authClient.getSession();
      } else {
        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (result.error) throw new Error(result.error.message);
        if (
          result.data &&
          "twoFactorRedirect" in result.data &&
          result.data.twoFactorRedirect
        )
          setSecondFactor(true);
        else setPassword("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }
  if (isPending)
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#346550" />
        <Text style={styles.muted}>Opening the gate…</Text>
      </SafeAreaView>
    );
  if (!session || secondFactor)
    return (
      <SafeAreaView style={styles.page}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.login}>
          <Image
            source={require("./assets/niblie-logo.png")}
            style={{ width: 190, height: 64 }}
            resizeMode="contain"
            accessibilityLabel="Niblie"
          />
          <Image
            source={require("./assets/niblie-tv.png")}
            style={styles.hero}
            resizeMode="contain"
            accessibilityLabel="Niblie, with a cat and goat"
          />
          <ServerSettings/>
          <Text style={styles.eyebrow}>A LITTLE CLOSER, EVERY DAY</Text>
          <Text style={styles.heading}>
            {secondFactor ? "One more little check." : "Good to have you back."}
          </Text>
          <Text style={styles.muted}>
            {secondFactor
              ? "Enter the code from your authenticator app."
              : "Your animals, cameras and little moments, all together."}
          </Text>
          {secondFactor ? (
            <TextInput
              accessibilityLabel="Authenticator code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
              style={styles.input}
            />
          ) : (
            <>
              <TextInput
                accessibilityLabel="Email address"
                placeholder="Email address"
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                value={email}
                onChangeText={setEmail}
                style={styles.input}
              />
              <TextInput
                accessibilityLabel="Password"
                placeholder="Password"
                secureTextEntry
                autoComplete="password"
                value={password}
                onChangeText={setPassword}
                style={styles.input}
              />
            </>
          )}
          {!!error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void login()}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>
              {busy
                ? "Just a moment…"
                : secondFactor
                  ? "Verify & continue"
                  : "Sign in →"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(API_URL + "/register")}
            style={styles.textButton}
          >
            <Text style={styles.link}>
              Create an account & set up 2FA on the web
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  if (!session.user.twoFactorEnabled)
    return (
      <SafeAreaView style={styles.center}>
        <Image
          source={require("./assets/niblie-logo.png")}
          style={{ width: 190, height: 64 }}
          resizeMode="contain"
          accessibilityLabel="Niblie"
        />
        <Text style={styles.heading}>Keep your home private.</Text>
        <Text style={styles.muted}>
          Complete authenticator setup on the website before viewing private
          cameras and recordings.
        </Text>
        <Pressable
          style={styles.primary}
          onPress={() => void Linking.openURL(API_URL + "/security")}
        >
          <Text style={styles.primaryText}>Open security setup</Text>
        </Pressable>
        <Pressable
          style={styles.textButton}
          onPress={async () => {
            await authClient.getSession();
          }}
        >
          <Text style={styles.link}>I’ve finished setup — refresh</Text>
        </Pressable>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="dark" />
      <View style={styles.topbar}>
        <Image
          source={require("./assets/niblie-logo.png")}
          style={{ width: 190, height: 64 }}
          resizeMode="contain"
          accessibilityLabel="Niblie"
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void authClient.signOut()}
        >
          <Text style={styles.link}>Sign out</Text>
        </Pressable>
      </View>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={busy}
            onRefresh={() => {
              setBusy(true);
              void load();
            }}
            tintColor="#346550"
          />
        }
        contentContainerStyle={styles.content}
      >
        <Text style={styles.eyebrow}>{household.toUpperCase()}</Text>
        <Text style={styles.heading}>
          {tab === "home"
            ? "A good day to check in."
            : tab === "animals"
              ? "The home team."
              : "Little moments."}
        </Text>
        {!!error && <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><ServerSettings/></>}
        {tab === "home" && (
          <>
            <View style={styles.statRow}>
              <View style={styles.stat}>
                <Text style={styles.statNumber}>{pets.length}</Text>
                <Text style={styles.muted}>familiar faces</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statNumber}>
                  {devices.filter((d) => d.streamKey).length}
                </Text>
                <Text style={styles.muted}>camera windows</Text>
              </View>
            </View>
            <Text style={styles.section}>Around the home</Text>
            {devices.map((d) => (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${d.name}`}
                disabled={!d.streamKey}
                onPress={() => setCamera(d)}
                style={styles.card}
              >
                <View style={styles.devicePreview}>
                  <Image
                    source={
                      d.kind === "fountain"
                        ? require("./assets/petlibro-dockstream-2-black.png")
                        : require("./assets/petlibro-granary-camera.png")
                    }
                    style={{ width: "100%", height: 170 }}
                    resizeMode="contain"
                    accessibilityLabel={
                      d.kind === "fountain"
                        ? "Black PETLIBRO Dockstream 2 fountain product photo"
                        : "PETLIBRO Granary camera feeder product photo"
                    }
                  />
                  <Text style={styles.previewLabel}>
                    {d.streamKey ? "Open live camera →" : "No camera"}
                  </Text>
                </View>
                <View style={styles.cardBody}>
                  <Text style={styles.caption}>{d.location || "At home"}</Text>
                  <Text style={styles.cardTitle}>{d.name}</Text>
                  <Text style={styles.muted}>
                    {d.streamKey
                      ? "Private camera bridge"
                      : d.kind === "fountain"
                        ? "Telemetry bridge not connected"
                        : "Device registered"}
                  </Text>
                </View>
              </Pressable>
            ))}
            {!devices.length && (
              <Text style={styles.empty}>
                Add your devices through the web app to open their cameras here.
              </Text>
            )}
          </>
        )}
        {tab === "animals" && (
          <>
            {pets.map((p) => (
              <View key={p.id} style={styles.card}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${p.name}'s profile`}
                  onPress={() => router.push(`/animals/${p.id}`)}
                  style={[styles.portrait, { backgroundColor: p.color }]}
                >
                  {p.photoFilename ? (
                    <AnimalPhoto
                      path={`/api/v1/pets/${p.id}/photo`}
                      label={p.name}
                      style={{ width: "100%", height: 180 }}
                    />
                  ) : (
                    <Text style={styles.animalEmoji}>
                      {p.species.toLowerCase() === "goat"
                        ? "🐐"
                        : p.species.toLowerCase() === "cat"
                          ? "🐈"
                          : "🌿"}
                    </Text>
                  )}
                </Pressable>
                <View style={styles.cardBody}>
                  <Text style={styles.caption}>{p.species}</Text>
                  <Text style={styles.cardTitle}>{p.name}</Text>
                  <Text style={styles.muted}>{p.breed || "One of a kind"}</Text>
                  {!!p.notes && <Text style={styles.notes}>{p.notes}</Text>}
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(`/animals/${p.id}`)}
                  >
                    <Text style={styles.link}>Open {p.name}’s profile →</Text>
                  </Pressable>
                  {canEdit && <TrainingPhotos petId={p.id} name={p.name} />}
                </View>
              </View>
            ))}
            {!pets.length && (
              <Text style={styles.empty}>
                There’s room for everyone. Add your animals through the web app.
              </Text>
            )}
          </>
        )}
        {tab === "moments" && (
          <>
            {recordings.map((r) => (
              <View key={r.id} style={styles.moment}>
                <Text style={styles.cardTitle}>
                  {pets.find((p) => p.id === r.petId)?.name ??
                    "A little visitor"}{" "}
                  stopped by
                </Text>
                <Text style={styles.muted}>
                  {formats.dateTime(r.startedAt)} · {r.durationSeconds}
                  s
                </Text>
                <Text style={styles.caption}>
                  {r.estimatedGrams != null
                    ? `~${r.estimatedGrams} g · estimate, ${r.confidence ?? "unknown"}% confidence`
                    : "Food intake not estimated"}
                </Text>
                <Text style={styles.notes}>
                  Playback is available in the web app’s authenticated recording
                  library.
                </Text>
              </View>
            ))}
            {!recordings.length && (
              <Text style={styles.empty}>
                Recorded visits will appear after a local recorder is connected.
              </Text>
            )}
          </>
        )}
        <Text style={styles.footer}>Made for paws, hooves & happy homes.</Text>
      </ScrollView>
      <View style={styles.tabs}>
        {(
          [
            ["home", "⌂", "At a glance"],
            ["animals", "♡", "Our animals"],
            ["moments", "▻", "Moments"],
          ] as const
        ).map(([key, icon, label]) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            key={key}
            onPress={() =>
              router.replace(
                key === "home"
                  ? "/"
                  : key === "animals"
                    ? "/animals"
                    : "/moments",
              )
            }
            style={styles.tab}
          >
            <Text style={[styles.tabIcon, tab === key && styles.selected]}>
              {icon}
            </Text>
            <Text style={[styles.tabLabel, tab === key && styles.selected]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={!!camera}
        onRequestClose={() => setCamera(null)}
        animationType="slide"
      >
        {camera && (
          <CameraView device={camera} onClose={() => setCamera(null)} />
        )}
      </Modal>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#faf9f5" },
  center: {
    flex: 1,
    backgroundColor: "#faf9f5",
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
    gap: 20,
  },
  topbar: {
    paddingHorizontal: 23,
    paddingVertical: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#e8ebe4",
  },
  logo: {
    fontSize: 30,
    fontWeight: "700",
    color: "#346550",
    letterSpacing: -1.3,
  },
  login: { padding: 28, gap: 17 },
  hero: { height: 190, width: "100%", borderRadius: 22, marginVertical: 12 },
  heading: {
    fontFamily: "Georgia",
    fontSize: 33,
    color: "#253e36",
    lineHeight: 39,
    letterSpacing: -1,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    color: "#91a17f",
    marginBottom: 10,
  },
  muted: { color: "#8b9684", fontSize: 13, lineHeight: 21 },
  input: {
    minHeight: 51,
    borderWidth: 1,
    borderColor: "#dce3d9",
    backgroundColor: "#fff",
    borderRadius: 11,
    padding: 14,
    color: "#253e36",
  },
  primary: {
    backgroundColor: "#346550",
    borderRadius: 12,
    padding: 17,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  link: { color: "#346550", fontSize: 12, fontWeight: "600" },
  textButton: { paddingVertical: 15, alignItems: "center" },
  error: {
    color: "#983d32",
    backgroundColor: "#fff1ed",
    padding: 15,
    borderRadius: 10,
    lineHeight: 21,
  },
  content: { padding: 23, paddingBottom: 30 },
  statRow: { flexDirection: "row", gap: 13, marginVertical: 25 },
  stat: { flex: 1, backgroundColor: "#eaf0e1", borderRadius: 16, padding: 20 },
  statNumber: { fontSize: 29, color: "#346550", marginBottom: 4 },
  section: {
    fontSize: 20,
    fontWeight: "600",
    color: "#253e36",
    marginBottom: 18,
    letterSpacing: -0.5,
  },
  card: {
    borderRadius: 17,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e8ebe4",
    marginBottom: 19,
  },
  devicePreview: {
    height: 160,
    backgroundColor: "#e2ead9",
    justifyContent: "center",
    alignItems: "center",
    gap: 13,
  },
  deviceEmoji: { fontSize: 50 },
  previewLabel: { fontSize: 12, color: "#7e936d" },
  cardBody: { padding: 19, gap: 6 },
  cardTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#253e36",
    letterSpacing: -0.5,
  },
  caption: {
    fontSize: 10,
    color: "#9baa8d",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  portrait: { height: 155, alignItems: "center", justifyContent: "center" },
  animalEmoji: { fontSize: 95 },
  notes: { fontSize: 12, lineHeight: 20, color: "#98a18e", marginTop: 5 },
  moment: {
    backgroundColor: "#fff",
    padding: 20,
    borderRadius: 13,
    marginVertical: 10,
    gap: 7,
  },
  empty: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#dbe2d1",
    borderRadius: 15,
    padding: 25,
    fontSize: 13,
    lineHeight: 23,
    color: "#91a17f",
    marginVertical: 20,
  },
  footer: {
    textAlign: "center",
    fontSize: 10,
    color: "#aeb7a2",
    paddingVertical: 25,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderColor: "#e8ebe4",
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 12, gap: 4 },
  tabIcon: { fontSize: 26, color: "#a4ad99" },
  tabLabel: { fontSize: 10, color: "#a4ad99" },
  selected: { color: "#346550" },
});
