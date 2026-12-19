import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, View, Text, ScrollView } from "react-native";
import { useEvent } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { API_URL, getAuthClient, type Device } from "./api";
import { cameraMode } from "./labels";
import { AnimalPhoto, useMediaCookie } from "./AnimalPhoto";
import { Action, ui } from "./ui";

const html = `<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#152e25;display:flex;align-items:center;height:100vh}video{width:100%;max-height:100vh}</style><video id="video" autoplay playsinline controls muted></video><script>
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

export function CameraView({
  device,
  onClose,
}: {
  device: Device;
  onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#152e25" }}>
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
      <Connection
        key={attempt}
        device={device}
        retry={() => setAttempt((v) => v + 1)}
      />
    </SafeAreaView>
  );
}
// A separate transport is important away from home. HLS uses the same
// authenticated HTTPS connection as the rest of the app. Older bridges
// can still use WebRTC, with a labelled still image as the last fallback.
function HlsVideo({
  device,
  onReady,
  onFailure,
}: {
  device: Device;
  onReady: () => void;
  onFailure: () => void;
}) {
  const cookie = useMediaCookie();
  if (!cookie) return null;
  return (
    <HlsPlayer
      device={device}
      cookie={cookie}
      onReady={onReady}
      onFailure={onFailure}
    />
  );
}
function HlsPlayer({
  device,
  cookie,
  onReady,
  onFailure,
}: {
  device: Device;
  cookie: string;
  onReady: () => void;
  onFailure: () => void;
}) {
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
      onFirstFrameRender={onReady}
    />
  );
}
type Mode = "hls" | "rtc" | "snapshot";
function Connection({ device, retry }: { device: Device; retry: () => void }) {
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
      mode={mode}
      onFallback={setMode}
    />
  );
}
function Stream({
  device,
  retry,
  mode,
  onFallback,
}: {
  device: Device;
  retry: () => void;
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
            style={{ flex: 1, backgroundColor: "#152e25" }}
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
      <ScrollView
        style={{ flexGrow: error ? 1 : 0 }}
        contentContainerStyle={{ padding: 18, gap: 12 }}
      >
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: error ? "#ffd8bb" : "#f2f6ec", fontSize: 16 }}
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
    </>
  );
}
