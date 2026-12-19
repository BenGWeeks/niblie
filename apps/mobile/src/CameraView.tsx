import { useEffect, useRef, useState } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { API_URL, getAuthClient, type Device } from "./api";
import { cameraMode } from "./labels";
import { AnimalPhoto } from "./AnimalPhoto";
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
function Connection({ device, retry }: { device: Device; retry: () => void }) {
  const ref = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [controller] = useState(() => new AbortController());
  const snapshot = cameraMode(device) === "snapshot";
  const path = "/api/v1/devices/" + device.id;
  useEffect(() => {
    if (ready || error) return;
    const timeout = setTimeout(
      () => setError("The camera took too long to respond."),
      20000,
    );
    return () => clearTimeout(timeout);
  }, [error, ready]);
  useEffect(() => () => controller.abort(), [controller]);
  const failed = () =>
    setError("Camera unavailable. Check the connection and try again.");
  return (
    <>
      {!error &&
        (snapshot ? (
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
                if (!response.ok) {
                  const result = await response.json();
                  setError(result.error || "Camera unavailable.");
                  return;
                }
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
                ? "Still image · refresh to check again"
                : "Live camera"
              : "Connecting to camera…")}
        </Text>
        {(!!error || snapshot) && (
          <Action
            title={error ? "Try again" : "Refresh snapshot"}
            onPress={retry}
          />
        )}
      </ScrollView>
    </>
  );
}
