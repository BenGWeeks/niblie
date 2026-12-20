import { ZoomSurface } from "./ZoomSurface";
import { useTranslate } from "./language";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useEvent } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  ArrowLeft,
  Maximize,
  Pause,
  Play,
  ZoomIn,
  ZoomOut,
} from "lucide-react-native";
import { API_URL, type Recording } from "./api";
import { playbackTime, scrubTime } from "./labels";

export function PlaybackMessage({
  message,
  backToPhoto,
}: {
  message: string;
  backToPhoto?: () => void;
}) {
  const tr = useTranslate();

  return (
    <View style={{ alignItems: "center", gap: 8, padding: 12 }}>
      <Text accessibilityRole="alert" style={styles.label}>
        {message}
      </Text>
      {backToPhoto && (
        <Pressable
          accessibilityRole="button"
          style={styles.pill}
          onPress={backToPhoto}
        >
          <ArrowLeft size={17} color="white" />
          <Text style={styles.label}>{tr("Back to photo")}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function MomentPlayer({
  clip,
  cookie,
  onAspect,
  immersive = false,
  zoomed = false,
  backToPhoto,
  toggleZoom,
}: {
  clip: Pick<Recording, "id" | "durationSeconds">;
  cookie: string;
  onAspect?: (aspect: number) => void;
  immersive?: boolean;
  zoomed?: boolean;
  backToPhoto?: () => void;
  toggleZoom?: () => void;
}) {
  const tr = useTranslate();

  const player = useVideoPlayer(
    {
      uri: API_URL + "/api/v1/recordings/" + clip.id + "/media",
      headers: { Cookie: cookie },
      contentType: "progressive",
      useCaching: false,
    },
    (p) => {
      p.timeUpdateEventInterval = 0.2;
      p.play();
    },
  );
  const view = useRef<VideoView>(null);
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });
  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const { videoTrack } = useEvent(player, "videoTrackChange", {
    videoTrack: player.videoTrack,
  });
  // Android may load one progressive video track without firing a change event.
  const source = useEvent(player, "sourceLoad");
  const size =
    videoTrack?.size ??
    source?.availableVideoTracks[0]?.size ??
    (status === "readyToPlay"
      ? player.availableVideoTracks[0]?.size
      : undefined);
  useEffect(() => {
    if (size && size.width > 0 && size.height > 0)
      onAspect?.(size.width / size.height);
  }, [size, onAspect]);
  const progress = useEvent(player, "timeUpdate");
  const [scrub, setScrub] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const [bar, setBar] = useState({ width: 0, height: 0 });
  // Keep all actions available to people using screen readers. Wait for
  // the platform response before starting the timeout.
  const [keepVisible, setKeepVisible] = useState(true);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setKeepVisible,
    );
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (active) setKeepVisible(on);
      })
      .catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const visible = keepVisible || !isPlaying || !hidden || scrub !== null;
  useEffect(() => {
    if (
      keepVisible ||
      hidden ||
      !isPlaying ||
      scrub !== null ||
      status !== "readyToPlay"
    )
      return;
    const timer = setTimeout(() => setHidden(true), 3500);
    return () => clearTimeout(timer);
  }, [hidden, isPlaying, keepVisible, scrub, status, zoomed, immersive]);
  const duration =
    Number.isFinite(player.duration) && player.duration > 0
      ? player.duration
      : clip.durationSeconds;
  const current =
    scrub ?? Math.min(duration, progress?.currentTime ?? player.currentTime);
  const position = duration > 0 ? Math.max(0, current / duration) : 0;
  const time = playbackTime(current) + " / " + playbackTime(duration);
  const enabled = status === "readyToPlay" && duration > 0 && width > 0;
  const control = {
    height: 44,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  if (status === "error")
    return (
      <PlaybackMessage
        backToPhoto={backToPhoto}
        message={
          immersive
            ? tr("Couldn’t play this moment.")
            : tr("Couldn’t play this moment. Try the browser link below.")
        }
      />
    );
  return (
    <>
      <ZoomSurface
        rightInset={immersive ? 44 : 10}
        topRight={
          toggleZoom && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={zoomed ? tr("Full frame") : tr("Zoom in")}
              style={[styles.pill, { width: 44, paddingHorizontal: 0 }]}
              onPress={toggleZoom}
            >
              {zoomed ? (
                <ZoomOut size={20} color="white" />
              ) : (
                <ZoomIn size={20} color="white" />
              )}
            </Pressable>
          )
        }
        label={
          visible ? tr("Hide playback controls") : tr("Show playback controls")
        }
        toggle={
          keepVisible || !isPlaying
            ? undefined
            : () => setHidden((value) => !value)
        }
      >
        <VideoView
          ref={view}
          player={player}
          surfaceType="textureView"
          contentFit={zoomed ? "cover" : "contain"}
          nativeControls={false}
          style={{ width: "100%", height: "100%" }}
        />
      </ZoomSurface>
      {backToPhoto && (
        <View
          style={[styles.top, immersive && { left: 44, right: 142 }]}
          pointerEvents="box-none"
        >
          <Pressable
            accessibilityRole="button"
            style={[styles.pill, { maxWidth: "100%" }]}
            onPress={backToPhoto}
          >
            <ArrowLeft size={17} color="white" />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.35}
              style={[styles.label, { flexShrink: 1 }]}
            >
              {tr("Back to photo")}
            </Text>
          </Pressable>
        </View>
      )}
      {visible && (
        <>
          <View
            pointerEvents="box-none"
            style={[
              styles.bar,
              immersive && { paddingHorizontal: 28, paddingBottom: 16 },
            ]}
          >
            <View
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              onLayout={({ nativeEvent: { layout } }) =>
                setBar({ width: layout.width, height: layout.height })
              }
            >
              <Svg key={bar.width} width={bar.width} height={bar.height}>
                <Defs>
                  <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="100%">
                    <Stop offset="0" stopColor="#081914" stopOpacity={0} />
                    <Stop
                      offset="0.48"
                      stopColor="#081914"
                      stopOpacity={0.62}
                    />
                    <Stop offset="1" stopColor="#081914" stopOpacity={0.9} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#scrim)" />
              </Svg>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? tr("Pause") : tr("Play")}
              style={control}
              onPress={() => {
                setHidden(false);
                if (isPlaying) player.pause();
                else {
                  if (duration > 0 && player.currentTime >= duration - 0.05)
                    player.replay();
                  else player.play();
                }
              }}
            >
              {isPlaying ? (
                <Pause size={20} color="white" />
              ) : (
                <Play size={20} color="white" />
              )}
            </Pressable>
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={tr("Playback position")}
              accessibilityValue={{
                min: 0,
                max: Math.ceil(duration),
                now: Math.floor(current),
                text: time,
              }}
              accessibilityState={{ disabled: !enabled }}
              accessibilityActions={[
                { name: "increment" },
                { name: "decrement" },
              ]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (enabled)
                  player.seekBy(
                    nativeEvent.actionName === "increment" ? 1 : -1,
                  );
              }}
              onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
              onStartShouldSetResponder={() => enabled}
              onResponderGrant={(e) =>
                setScrub(scrubTime(e.nativeEvent.locationX, width, duration))
              }
              onResponderMove={(e) =>
                setScrub(scrubTime(e.nativeEvent.locationX, width, duration))
              }
              onResponderRelease={(e) => {
                player.seekBy(
                  scrubTime(e.nativeEvent.locationX, width, duration) -
                    player.currentTime,
                );
                setScrub(null);
              }}
              onResponderTerminate={() => setScrub(null)}
              onResponderTerminationRequest={() => false}
              style={{
                height: 44,
                flex: 1,
                justifyContent: "center",
                marginHorizontal: 8,
              }}
            >
              <View
                pointerEvents="none"
                style={{
                  height: 5,
                  borderRadius: 4,
                  backgroundColor: "#ffffff66",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: position * width,
                    height: 5,
                    borderRadius: 4,
                    backgroundColor: "#c1f0ba",
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    left: position * width - 7,
                    height: 14,
                    width: 14,
                    borderRadius: 7,
                    backgroundColor: "white",
                  }}
                />
              </View>
            </View>
            <Text
              style={{
                color: "white",
                fontSize: 13,
                fontVariant: ["tabular-nums"],
                marginLeft: 6,
              }}
              maxFontSizeMultiplier={1.45}
            >
              {time}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("Full screen")}
              style={control}
              onPress={() => {
                setHidden(false);
                void view.current?.enterFullscreen();
              }}
            >
              <Maximize size={18} color="white" />
            </Pressable>
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  top: {
    position: "absolute",
    top: 8,
    left: 10,
    right: 106,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 26,
    paddingBottom: 3,
    paddingHorizontal: 4,
  },
  pill: {
    backgroundColor: "#10271fbf",
    borderRadius: 24,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 13,
  },
  label: { color: "white", fontSize: 14, fontWeight: "600" },
});
