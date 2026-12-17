import { useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { API_URL, authClient, type Device } from "./api";

const html = `<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#152e25;display:flex;align-items:center;height:100vh}video{width:100%;max-height:100vh}</style><video id="video" autoplay playsinline controls muted></video><script>
const pc=new RTCPeerConnection();pc.addTransceiver('video',{direction:'recvonly'});pc.addTransceiver('audio',{direction:'recvonly'});
pc.ontrack=e=>{document.getElementById('video').srcObject=e.streams[0]||new MediaStream([e.track]);};
window.receiveAnswer=async sdp=>{try{await pc.setRemoteDescription({type:'answer',sdp});}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({type:'error'}));}};
(async()=>{await pc.setLocalDescription(await pc.createOffer());await new Promise(r=>{if(pc.iceGatheringState==='complete')r();else{const t=setTimeout(r,2500);pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);r();}};}});window.ReactNativeWebView.postMessage(JSON.stringify({type:'offer',sdp:pc.localDescription.sdp}));})();
window.addEventListener('pagehide',()=>pc.close());</script></html>`;

export function CameraView({
  device,
  onClose,
}: {
  device: Device;
  onClose: () => void;
}) {
  const ref = useRef<WebView<object>>(null);
  const [error, setError] = useState("");
  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <Text style={styles.title}>{device.name}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={styles.close}
        >
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <WebView<object>
        ref={ref}
        style={styles.video}
        originWhitelist={["about:blank"]}
        source={{ html }}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onShouldStartLoadWithRequest={(r) =>
          r.url === "about:blank" || r.url.startsWith("about:blank#")
        }
        onMessage={async (event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data) as {
              type: string;
              sdp?: string;
            };
            if (data.type !== "offer" || !data.sdp?.startsWith("v=0")) return;
            const response = await fetch(
              `${API_URL}/api/v1/devices/${device.id}/live`,
              {
                method: "POST",
                headers: {
                  Cookie: await authClient.getCookie(),
                  "Content-Type": "application/sdp",
                },
                body: data.sdp,
              },
            );
            if (!response.ok) {
              const result = await response.json();
              throw new Error(result.error ?? "Camera unavailable.");
            }
            ref.current?.injectJavaScript(
              `window.receiveAnswer(${JSON.stringify(await response.text())});true;`,
            );
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not open camera.");
          }
        }}
      />
      <Text style={styles.caption}>
        Private local camera · connected through your household server
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#152e25", paddingTop: 55 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 20,
  },
  title: { color: "#fff9ed", fontSize: 21, fontWeight: "600", flex: 1 },
  close: { padding: 12 },
  closeText: { color: "#d9e7c8", fontWeight: "600" },
  video: { flex: 1, backgroundColor: "#152e25" },
  caption: { color: "#9ab291", padding: 20, fontSize: 11 },
  error: { color: "#ffd8bb", padding: 20 },
});
