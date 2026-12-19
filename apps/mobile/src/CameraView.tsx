import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  Text,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { useEvent } from "expo";
import { Stack } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { WebView } from "react-native-webview";
import { API_URL, getAuthClient, type Device } from "./api";
import { cameraMode } from "./labels";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import { Action, ui } from "./ui";

const html = `<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#000}video{display:block;width:100vw;height:100vh;object-fit:contain}</style><video id="video" autoplay playsinline controls muted></video><script>
const send=(type,sdp)=>window.ReactNativeWebView.postMessage(JSON.stringify({type,sdp}));
(async()=>{
 const pc=new RTCPeerConnection();
 const video=document.getElementById('video');
 const stream=new MediaStream();
 pc.addTransceiver('video',{direction:'recvonly'});
 pc.addTransceiver('audio',{direction:'recvonly'});
 pc.ontrack=e=>{stream.addTrack(e.track);video.srcObject=stream;e.track.onended=()=>send("error")};
 video.onplaying=()=>send("playing");
 video.onerror=()=>send("error");
 pc.onconnectionstatechange=()=>{if(['failed','disconnected'].includes(pc.connectionState))send('error')};
 window.receiveAnswer=sdp=>pc.setRemoteDescription({type:'answer',sdp}).catch(()=>send('error'));
 window.addEventListener('pagehide',()=>pc.close());
 await pc.setLocalDescription(await pc.createOffer());
 await new Promise(r=>{if(pc.iceGatheringState==='complete')r();else{const t=setTimeout(r,2500);pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);r();}};}});send("offer",pc.localDescription.sdp);
})().catch(()=>send('error'));</script></html>`;

// Stay in the current native window so rotating can hide both system bars
// without re-presenting a modal or interrupting the active player.
export function CameraHost({
  children,
}: {
  children: (open: (device: Device) => void) => ReactNode;
}) {
  const [camera, setCamera] = useState<Device | null>(null);
  const { width, height } = useWindowDimensions();
  const fullscreen = !!camera && width > height;
  const close = useCallback(() => setCamera(null), []);
  useEffect(() => {
    if (!camera) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => listener.remove();
  }, [camera, close]);
  return (
    <>
      <Stack.Screen
        options={{
          navigationBarHidden: fullscreen,
          statusBarHidden: fullscreen,
          statusBarStyle: camera ? "light" : "dark",
        }}
      />
      <SafeAreaView
        style={ui.page}
        accessibilityElementsHidden={!!camera}
        importantForAccessibility={camera ? "no-hide-descendants" : "auto"}
        pointerEvents={camera ? "none" : "auto"}
      >
        {children(setCamera)}
      </SafeAreaView>
      {camera && (
        <CameraView device={camera} fullscreen={fullscreen} onClose={close} />
      )}
    </>
  );
}

function CameraView({
  device,
  fullscreen,
  onClose,
}: {
  device: Device;
  fullscreen: boolean;
  onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView
      accessibilityViewIsModal
      edges={fullscreen ? [] : undefined}
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: fullscreen ? "#000" : "#152e25" },
      ]}
    >
      {!fullscreen && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 16,
            gap: 12,
          }}
        >
          <Text style={[ui.title, { color: "white", flex: 1 }]}>
            {device.name}
          </Text>
          <Action title="Close" onPress={onClose} />
        </View>
      )}
      <Connection
        key={attempt}
        device={device}
        fullscreen={fullscreen}
        retry={() => setAttempt((v) => v + 1)}
      />
      {fullscreen && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Close camera · " + device.name}
          onPress={onClose}
          style={[
            styles.close,
            { top: insets.top + 10, right: insets.right + 12 },
          ]}
        >
          <X size={22} color="white" />
        </Pressable>
      )}
    </SafeAreaView>
  );
}
// A separate transport is important away from home. HLS uses the same
// authenticated HTTPS connection as the rest of the app. Older bridges
// can still use WebRTC, with a labelled still image as the last fallback.
type HlsProps = {
  device: Device;
  fullscreen: boolean;
  onReady: () => void;
  onFailure: () => void;
};
function HlsVideo(props: HlsProps) {
  const cookie = useMediaCookie();
  if (!cookie) return null;
  return <HlsPlayer {...props} cookie={cookie} />;
}
function HlsPlayer({
  device,
  fullscreen,
  cookie,
  onReady,
  onFailure,
}: HlsProps & { cookie: string }) {
  const player = useVideoPlayer(
    {
      uri:
        API_URL +
        "/api/v1/devices/" +
        encodeURIComponent(device.id) +
        "/live/index.m3u8",
      headers: { Cookie: cookie },
      contentType: "hls",
      useCaching: false,
    },
    (p) => {
      p.muted = true;
      p.play();
    },
  );
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });
  useEffect(() => {
    if (status === "error") onFailure();
  }, [status, onFailure]);
  return (
    <VideoView
      player={player}
      style={{ flex: 1, width: "100%" }}
      contentFit="contain"
      nativeControls
      fullscreenOptions={{ enable: !fullscreen }}
      onFirstFrameRender={onReady}
    />
  );
}
type Mode = "hls" | "rtc" | "snapshot";
type ConnectionProps = {
  device: Device;
  retry: () => void;
  fullscreen: boolean;
};
function Connection({ device, retry, fullscreen }: ConnectionProps) {
  const [mode, setMode] = useState<Mode>(() =>
    cameraMode(device) === "snapshot" ? "snapshot" : "hls",
  );
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);
  if (!active) return null;
  return (
    <Stream
      key={mode}
      device={device}
      retry={retry}
      fullscreen={fullscreen}
      mode={mode}
      onFallback={setMode}
    />
  );
}
function Stream({
  device,
  retry,
  fullscreen,
  mode,
  onFallback,
}: ConnectionProps & {
  mode: Mode;
  onFallback: (mode: Mode) => void;
}) {
  const ref = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [controller] = useState(() => new AbortController());
  const snapshot = mode === "snapshot";
  const path = "/api/v1/devices/" + device.id;
  const failed = useCallback(() => {
    if (controller.signal.aborted) return;
    if (mode === "hls") onFallback("rtc");
    else if (mode === "rtc") onFallback("snapshot");
    else setError("Camera unavailable. Check the connection and try again.");
  }, [controller, mode, onFallback]);
  useEffect(() => {
    if (ready || error) return;
    const timeout = setTimeout(failed, mode === "rtc" ? 6500 : 15000);
    return () => clearTimeout(timeout);
  }, [error, ready, mode, failed]);
  useEffect(() => () => controller.abort(), [controller]);
  return (
    <>
      {!error &&
        (mode === "hls" ? (
          <HlsVideo
            device={device}
            fullscreen={fullscreen}
            onReady={() => setReady(true)}
            onFailure={failed}
          />
        ) : snapshot ? (
          <View style={{ flex: 1, justifyContent: "center" }}>
            <AnimalPhoto
              path={path + "/snapshot"}
              label={device.name + " snapshot"}
              style={{ height: "100%", width: "100%" }}
              onReady={() => setReady(true)}
              onFailure={failed}
            />
          </View>
        ) : (
          <WebView<object>
            ref={ref}
            style={{ flex: 1, backgroundColor: "#000" }}
            originWhitelist={["about:blank"]}
            source={{ html }}
            javaScriptEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onError={failed}
            onContentProcessDidTerminate={failed}
            onRenderProcessGone={failed}
            onShouldStartLoadWithRequest={(r) =>
              r.url === "about:blank" || r.url.startsWith("about:blank#")
            }
            onMessage={async (event) => {
              try {
                const data = JSON.parse(event.nativeEvent.data) as {
                  type: string;
                  sdp?: string;
                };
                if (data.type === "error") return failed();
                if (data.type === "playing") return setReady(true);
                if (data.type !== "offer" || !data.sdp?.startsWith("v=0"))
                  return;
                const response = await fetch(API_URL + path + "/live", {
                  method: "POST",
                  headers: {
                    Cookie: await getAuthClient().getCookie(),
                    "Content-Type": "application/sdp",
                  },
                  body: data.sdp,
                  signal: controller.signal,
                });
                if (!response.ok) return failed();
                const answer = await response.text();
                ref.current?.injectJavaScript(
                  "window.receiveAnswer(" + JSON.stringify(answer) + ");true;",
                );
              } catch {
                if (!controller.signal.aborted) failed();
              }
            }}
          />
        ))}
      {(!fullscreen || !ready || snapshot || !!error) && (
        <ScrollView
          style={[
            { flexGrow: error ? 1 : 0 },
            fullscreen && !error && styles.notice,
          ]}
          contentContainerStyle={[
            { padding: 18, gap: 12 },
            fullscreen && styles.compact,
            !!error && { flexGrow: 1, justifyContent: "center" },
          ]}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color: error ? "#ffd8bb" : "#f2f6ec",
              fontSize: 16,
              flexShrink: 1,
            }}
          >
            {error ||
              (ready
                ? snapshot
                  ? cameraMode(device) === "live"
                    ? "Live video is unavailable. Showing a still image."
                    : "Still image · refresh to check again"
                  : "Live camera"
                : "Connecting to camera…")}
          </Text>
          {(!!error || snapshot) && (
            <Action
              title={
                error || cameraMode(device) === "live"
                  ? "Try again"
                  : "Refresh snapshot"
              }
              onPress={retry}
            />
          )}
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  close: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  notice: {
    position: "absolute",
    bottom: 12,
    maxWidth: "84%",
    alignSelf: "center",
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.75)",
  },
  compact: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
});
