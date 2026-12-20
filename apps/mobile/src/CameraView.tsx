import { useTranslate } from "./language";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  View,
  Text,
  ScrollView,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { useEvent } from "expo";
import { Stack, useIsFocused } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Maximize2, Radio, X } from "lucide-react-native";
import { WebView } from "react-native-webview";
import { API_URL, getAuthClient, type Device } from "./api";
import { cameraMode } from "./labels";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import { Action, ui } from "./ui";

const rtcPage = (
  preview: boolean,
) => `<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#000}video{display:block;width:100vw;height:100vh;object-fit:contain}</style><video id="video" autoplay playsinline ${preview ? "" : "controls"} muted></video><script>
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

const ViewerOpen = createContext(false);
export function useCameraOpen() {
  return useContext(ViewerOpen);
}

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
        style={[
          ui.page,
          !!camera && Platform.OS === "android" && styles.hidden,
        ]}
        accessibilityElementsHidden={!!camera}
        importantForAccessibility={camera ? "no-hide-descendants" : "auto"}
        pointerEvents={camera ? "none" : "auto"}
      >
        <ViewerOpen value={!!camera}>{children(setCamera)}</ViewerOpen>
      </SafeAreaView>
      {camera && (
        <CameraView device={camera} fullscreen={fullscreen} onClose={close} />
      )}
    </>
  );
}

export function CameraPreview({
  device,
  visible,
  onLayout,
  onOpen,
}: {
  device: Device;
  visible: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  onOpen: () => void;
}) {
  const tr = useTranslate();

  const viewerOpen = useContext(ViewerOpen);
  const focused = useIsFocused();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        (cameraMode(device) === "live"
          ? tr("Open live camera for") + " "
          : tr("Open snapshot for") + " ") +
        device.name +
        (device.recordedPreview ? ", " + tr("Last recording") : "")
      }
      onPress={onOpen}
      onLayout={onLayout}
      style={styles.preview}
    >
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {visible && focused && !viewerOpen && (
          <Connection device={device} preview />
        )}
        <View style={styles.expand}>
          <Maximize2 size={18} color="white" />
        </View>
      </View>
    </Pressable>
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
  const tr = useTranslate();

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
          <Action title={tr("Close")} onPress={onClose} />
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
          accessibilityLabel={tr("Close camera ·") + " " + device.name}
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
  preview: boolean;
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
  preview,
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
      if (preview) p.audioMixingMode = "mixWithOthers";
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
      surfaceType={preview ? "textureView" : "surfaceView"}
      nativeControls={!preview}
      fullscreenOptions={{ enable: !preview && !fullscreen }}
      onFirstFrameRender={onReady}
    />
  );
}
type Mode = "hls" | "rtc" | "snapshot";
type ConnectionProps = { device: Device } & (
  | { preview: true; fullscreen?: false; retry?: never }
  | { preview?: false; fullscreen: boolean; retry: () => void }
);
function Connection(props: ConnectionProps) {
  const [mode, setMode] = useState<Mode>(() =>
    cameraMode(props.device) === "snapshot" ? "snapshot" : "hls",
  );
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);
  if (!active) return null;
  return <Stream key={mode} {...props} mode={mode} onFallback={setMode} />;
}
function Stream({
  device,
  retry,
  fullscreen = false,
  preview,
  mode,
  onFallback,
}: ConnectionProps & {
  mode: Mode;
  onFallback: (mode: Mode) => void;
}) {
  const tr = useTranslate();

  const ref = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [controller] = useState(() => new AbortController());
  const snapshot = mode === "snapshot";
  const recorded = !!device.recordedPreview && snapshot;
  const refreshImages =
    !recorded && snapshot && cameraMode(device) === "snapshot";
  const path = "/api/v1/devices/" + encodeURIComponent(device.id);
  const failed = useCallback(() => {
    if (controller.signal.aborted) return;
    if (mode === "hls") onFallback("rtc");
    else if (mode === "rtc") onFallback("snapshot");
    else
      setError(tr("Camera unavailable. Check the connection and try again."));
  }, [controller, mode, onFallback, tr]);
  useEffect(() => {
    if (snapshot || ready || error) return;
    const timeout = setTimeout(failed, mode === "rtc" ? 6500 : 15000);
    return () => clearTimeout(timeout);
  }, [error, ready, snapshot, mode, failed]);
  useEffect(() => () => controller.abort(), [controller]);
  return (
    <>
      {!error &&
        (mode === "hls" ? (
          <HlsVideo
            device={device}
            fullscreen={fullscreen}
            preview={!!preview}
            onReady={() => setReady(true)}
            onFailure={failed}
          />
        ) : snapshot ? (
          <View style={{ flex: 1, justifyContent: "center" }}>
            <CameraSnapshot
              path={path + "/snapshot"}
              label={device.name + " snapshot"}
              refresh={refreshImages}
              onReady={() => setReady(true)}
              onFailure={failed}
            />
          </View>
        ) : (
          <WebView<object>
            ref={ref}
            style={{ flex: 1, backgroundColor: "#000" }}
            originWhitelist={["about:blank"]}
            source={{ html: rtcPage(!!preview) }}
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
      {preview ? (
        <PreviewStatus
          ready={ready}
          error={!!error}
          recorded={recorded}
          still={snapshot && !refreshImages}
          images={refreshImages}
        />
      ) : (
        (!fullscreen || !ready || snapshot || !!error) && (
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
                    ? recorded
                      ? tr("Still from the latest camera recording")
                      : refreshImages
                        ? tr(
                            "Snapshots from Home Assistant refresh about every 2 seconds.",
                          )
                        : tr(
                            "Live video is unavailable. Showing a still image.",
                          )
                    : tr("Live camera")
                  : tr("Connecting to camera…"))}
            </Text>
            {(!!error || (snapshot && !refreshImages)) && (
              <Action
                title={
                  recorded && !error ? tr("Refresh preview") : tr("Try again")
                }
                onPress={retry}
              />
            )}
          </ScrollView>
        )
      )}
    </>
  );
}

// Request the next image only after the last one loaded. A fallback still
// from a video camera stays a single, clearly labelled snapshot.
function CameraSnapshot({
  path,
  label,
  refresh,
  onReady,
  onFailure,
}: {
  path: string;
  label: string;
  refresh: boolean;
  onReady: () => void;
  onFailure: () => void;
}) {
  const [frame, setFrame] = useState(0);
  const [displayed, setDisplayed] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    timer.current = setTimeout(onFailure, 15000);
    return () => clearTimeout(timer.current);
  }, [frame, onFailure]);
  // Keep the last decoded frame behind the incoming image. In particular,
  // a slow image request must not blank the camera every two seconds.
  const frames = displayed === frame ? [frame] : [displayed, frame];
  return frames.map((index) => (
    <AnimalPhoto
      key={index}
      path={refresh ? path + "?frame=" + index : path}
      label={label}
      fadeDuration={0}
      style={{ position: "absolute", height: "100%", width: "100%" }}
      onReady={() => {
        if (index !== frame) return;
        clearTimeout(timer.current);
        setDisplayed(frame);
        onReady();
        if (refresh)
          timer.current = setTimeout(() => setFrame((n) => n + 1), 2000);
      }}
      onFailure={index === frame ? onFailure : undefined}
    />
  ));
}

function PreviewStatus({
  recorded,
  ready,
  error,
  still,
  images,
}: {
  ready: boolean;
  error: boolean;
  recorded: boolean;
  still: boolean;
  images: boolean;
}) {
  const tr = useTranslate();

  const live = ready && !error && !still && !images;
  const title = error
    ? tr("Preview unavailable")
    : !ready
      ? tr("Connecting…")
      : recorded
        ? tr("Last recording")
        : still
          ? tr("Video unavailable · still image")
          : images
            ? tr("Snapshots · 2s")
            : tr("Live video");
  return (
    <View style={[styles.badge, live && { backgroundColor: "#245c44" }]}>
      {live && <Radio color="white" size={15} />}
      <Text style={styles.status}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Keep the list mounted for Back, but remove its native controls while
  // the player covers it. Android can still expose obscured tabs otherwise.
  hidden: { display: "none" },
  preview: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#152e25",
    borderRadius: 12,
    overflow: "hidden",
  },
  expand: {
    position: "absolute",
    right: 10,
    bottom: 10,
    padding: 9,
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 20,
  },
  badge: {
    position: "absolute",
    left: 10,
    top: 10,
    maxWidth: "90%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  status: { color: "#fff", fontWeight: "700", fontSize: 13, flexShrink: 1 },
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
