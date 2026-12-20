import { authError } from "../web/src/lib/language";
import type { Household } from "../web/src/lib/types";
import { LanguagePicker, useTranslate } from "./src/language";
import { useEffect, useState, type ReactNode } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { API_URL, ApiError, getAuthClient, type Device } from "./src/api";
import { ServerSettings, ServerSetup } from "./src/ServerSettings";
import { Action, ui, WebLink } from "./src/ui";
import { Dashboard } from "./src/Dashboard";
import { useLocalPhoneChecks } from "./src/local-notifications";
import { disableLocalPhone } from "./src/local-notifications-task";
import { CameraHost } from "./src/CameraView";
import type { Tab } from "./src/navigation";
import { useResource, useSubmission } from "./src/resource";

function Brand({ compact = false }: { compact?: boolean }) {
  const { width, height } = useWindowDimensions();
  const size = Math.min(compact ? 134 : height < 720 ? 144 : 180, width * 0.5);
  return (
    <Image
      source={require("./assets/niblie-logo.png")}
      style={{ width: size, height: size / 3 }}
      resizeMode="contain"
      accessibilityLabel="Niblie"
    />
  );
}

function Form({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={ui.page}>
      <StatusBar style="dark" />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 22,
          gap: 12,
          width: "100%",
          maxWidth: 520,
          alignSelf: "center",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <Brand compact />
          <LanguagePicker compact />
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Invitation() {
  const tr = useTranslate();

  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  async function follow() {
    setError("");
    try {
      const url = new URL(value.trim());
      if (
        url.origin !== new URL(API_URL).origin ||
        url.username ||
        url.password ||
        url.hash ||
        url.search ||
        !/^\/invite\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)
      )
        throw Error();
      await Linking.openURL(API_URL + url.pathname);
      setValue("");
    } catch {
      setError(
        tr(
          "Use the full invitation link for this server. Check the server address and your browser.",
        ),
      );
    }
  }
  return (
    <View style={ui.stack}>
      <Text style={ui.muted}>
        {tr(
          "Access is by invitation. Open your family’s link in a browser, use the invited email and join the household. Then return here.",
        )}
      </Text>
      {!open ? (
        <Action
          title={tr("I have an invitation link")}
          onPress={() => setOpen(true)}
        />
      ) : (
        <>
          <Text style={ui.link}>{tr("Invitation link")}</Text>
          <TextInput
            style={ui.input}
            accessibilityLabel={tr("Invitation link")}
            placeholder={tr("Paste your family’s link")}
            value={value}
            autoCorrect={false}
            autoCapitalize="none"
            keyboardType="url"
            onChangeText={setValue}
          />
          {!!error && (
            <Text accessibilityRole="alert" style={ui.error}>
              {error}
            </Text>
          )}
          <Action
            title={tr("Open invitation in browser")}
            onPress={() => void follow()}
          />
        </>
      )}
    </View>
  );
}

function Login({ isPending }: { isPending: boolean }) {
  const tr = useTranslate();

  const authClient = getAuthClient();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [stage, setStage] = useState<"login" | "totp" | "backup">("login");
  const { busy, begin, finish } = useSubmission(),
    [error, setError] = useState("");
  const { refetch } = authClient.useSession();
  const backup = stage === "backup",
    verify = stage !== "login";
  function change(next: typeof stage) {
    setError("");
    setStage(next);
    setCode("");
    setPassword("");
  }
  async function login() {
    if (!begin()) return;
    setError("");
    try {
      if (verify) {
        const input = { code: code.trim() };
        if (!input.code || (!backup && !/^\d{6}$/.test(input.code)))
          throw Error(
            backup
              ? tr("Enter your recovery code.")
              : tr("Enter the six digits from your authenticator."),
          );
        const result = backup
          ? await authClient.twoFactor.verifyBackupCode(input)
          : await authClient.twoFactor.verifyTotp(input);
        if (result.error)
          throw Error(
            authError(result.error, tr("Check your code and try again."), tr),
          );
        await refetch();
      } else {
        if (!email.trim() || !password)
          throw Error(tr("Enter your email and password."));
        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (result.error)
          throw Error(
            authError(result.error, tr("Check your email and password."), tr),
          );
        if (
          result.data &&
          "twoFactorRedirect" in result.data &&
          result.data.twoFactorRedirect
        )
          change("totp");
        else await refetch();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not sign in."));
    } finally {
      finish();
    }
  }
  // Better Auth rechecks the session while the authenticator challenge is
  // pending. Keep this component mounted so its challenge survives the refresh.
  if (isPending && !verify && !busy && !email && !password)
    return (
      <Form>
        <ActivityIndicator color="#346550" />
        <Text style={ui.muted}>{tr("Checking your account…")}</Text>
      </Form>
    );
  return (
    <Form>
      {!verify && <ServerSettings />}
      <Text
        accessibilityRole="header"
        style={{ fontSize: 27, fontWeight: "600", color: "#253e36" }}
      >
        {verify
          ? backup
            ? tr("Use a recovery code")
            : tr("Check your authenticator")
          : tr("Welcome back")}
      </Text>
      {verify ? (
        <>
          <Text style={ui.muted}>
            {backup
              ? tr("Enter one unused recovery code for") + " "
              : tr("Enter the six-digit code for") + " "}
            {email.trim()}.
          </Text>
          <TextInput
            key={stage}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={backup ? "off" : "one-time-code"}
            keyboardType={backup ? "default" : "number-pad"}
            maxLength={backup ? undefined : 6}
            accessibilityLabel={
              backup ? tr("Recovery code") : tr("Authenticator code")
            }
            style={ui.input}
            onChangeText={setCode}
            value={code}
            editable={!busy}
            onSubmitEditing={() => void login()}
          />
        </>
      ) : (
        <>
          <Text style={ui.link}>{tr("Email address")}</Text>
          <TextInput
            style={ui.input}
            accessibilityLabel={tr("Email address")}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
          />
          <Text style={ui.link}>{tr("Password")}</Text>
          <TextInput
            style={ui.input}
            accessibilityLabel={tr("Password")}
            autoComplete="password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            editable={!busy}
            onSubmitEditing={() => void login()}
          />
        </>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      <Action
        primary
        title={
          busy
            ? tr("Checking…")
            : verify
              ? tr("Verify and continue")
              : tr("Sign in")
        }
        disabled={busy}
        onPress={() => void login()}
      />
      {verify ? (
        <>
          <Action
            title={
              backup
                ? tr("Use authenticator instead")
                : tr("Use a recovery code")
            }
            disabled={busy}
            onPress={() => change(backup ? "totp" : "backup")}
          />
          <Action
            title={tr("Back to sign in")}
            disabled={busy}
            onPress={() => change("login")}
          />
        </>
      ) : (
        <Invitation />
      )}
    </Form>
  );
}

function SignOut() {
  const tr = useTranslate();

  const authClient = getAuthClient();
  const { busy, begin, finish } = useSubmission(),
    [failed, setFailed] = useState(false);
  async function signOut() {
    if (!begin()) return;
    try {
      await disableLocalPhone().catch(() => {});
      const result = await authClient.signOut();
      if (result.error) throw Error();
      authClient.hydrateSession(null);
    } catch {
      setFailed(true);
      finish();
    }
  }
  return (
    <Pressable
      accessibilityRole="button"
      style={{
        minHeight: 46,
        justifyContent: "center",
        paddingHorizontal: 6,
        flexShrink: 1,
      }}
      disabled={busy}
      onPress={() => void signOut()}
    >
      <Text style={ui.link}>
        {busy
          ? tr("Signing out…")
          : failed
            ? tr("Retry sign out")
            : tr("Sign out")}
      </Text>
    </Pressable>
  );
}

type AppProps = {
  view?: Tab;
  children?:
    ReactNode | ((onOpenCamera: (device: Device) => void) => ReactNode);
};

export default function App(props: AppProps) {
  if (!API_URL)
    return (
      <Form>
        <ServerSetup />
      </Form>
    );
  return <ConnectedApp {...props} />;
}

function ConnectedApp({ view = "home", children }: AppProps) {
  const tr = useTranslate();

  const authClient = getAuthClient();
  const {
    data: session,
    isPending,
    refetch,
    isRefetching,
    error,
  } = authClient.useSession();
  useEffect(() => {
    if (!session || session.user.twoFactorEnabled) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => listener.remove();
  }, [session, refetch]);
  if (!session) return <Login isPending={isPending} />;
  if (!session.user.twoFactorEnabled)
    return (
      <Form>
        <Text style={ui.title}>{tr("Set up your authenticator")}</Text>
        <Text style={ui.muted}>
          {tr(
            "Sign in as {0} in your browser. Save the recovery codes and come back here to continue.",
            session.user.email,
          )}
        </Text>
        <WebLink title={tr("Open security setup")} path="/security" />
        {!!error && (
          <Text accessibilityRole="alert" style={ui.error}>
            {tr("Couldn’t check your setup. Please try again.")}
          </Text>
        )}
        <Action
          primary
          title={
            isRefetching ? tr("Checking…") : tr("I’ve finished setup · refresh")
          }
          disabled={isRefetching}
          onPress={() => void refetch()}
        />
        <SignOut />
      </Form>
    );
  const org =
    "activeOrganizationId" in session.session
      ? session.session.activeOrganizationId
      : "";
  return (
    <Membership
      key={[session.user.id, session.session.id, org].join("/")}
      view={view}
    >
      {children}
    </Membership>
  );
}

function Membership({
  view,
  children,
}: {
  view: Tab;
  children?: AppProps["children"];
}) {
  const tr = useTranslate();

  const authClient = getAuthClient();
  const { data, error, loading, refresh } =
    useResource<Household>("/api/v1/household");
  const { refetch, data: session } = authClient.useSession();
  useLocalPhoneChecks(
    session && data
      ? [session.user.id, session.session.id, data.id].join("/")
      : undefined,
  );
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => listener.remove();
  }, [refresh]);
  if (!data) {
    if (!error)
      return (
        <Form>
          <ActivityIndicator color="#346550" />
          <Text style={ui.muted}>{tr("Opening your household…")}</Text>
        </Form>
      );
    const invited = error instanceof ApiError && error.status === 409;
    return (
      <Form>
        <Text style={ui.title}>
          {invited
            ? tr("Join your household")
            : tr("Couldn’t open your household")}
        </Text>
        {invited ? (
          <Invitation />
        ) : (
          <Text accessibilityRole="alert" style={ui.error}>
            {error.message}
          </Text>
        )}
        <Action
          primary
          title={
            loading
              ? tr("Checking…")
              : invited
                ? tr("I’ve joined · check again")
                : tr("Try again")
          }
          disabled={loading}
          onPress={() => void Promise.all([refetch(), refresh()])}
        />
        <ServerSettings />
        <SignOut />
      </Form>
    );
  }
  return (
    <CameraHost key={data.id}>
      {(onOpenCamera) =>
        typeof children === "function"
          ? children(onOpenCamera)
          : (children ?? (
              <>
                <View
                  style={{
                    paddingHorizontal: 18,
                    paddingVertical: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderBottomWidth: 1,
                    borderBottomColor: "#dce3d9",
                  }}
                >
                  <Brand compact />
                  <Text
                    style={[ui.link, { flexShrink: 1, textAlign: "right" }]}
                    numberOfLines={2}
                  >
                    {data.name}
                  </Text>
                </View>
                <Dashboard
                  view={view}
                  home={data}
                  onOpenCamera={onOpenCamera}
                  onRefresh={refresh}
                  signOut={<SignOut />}
                />
              </>
            ))
      }
    </CameraHost>
  );
}
