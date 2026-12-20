import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useEvent } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import { Maximize, Pause, Play } from "lucide-react-native";
import { API_URL, type Recording } from "./api";
import { playbackTime, scrubTime } from "./labels";

export function MomentPlayer({
  clip,
  cookie,
  onAspect,
  immersive = false,
  zoomed = false,
}: {
  clip: Pick<Recording, "id" | "durationSeconds">;
  cookie: string;
  onAspect?: (aspect: number) => void;
  immersive?: boolean;
  zoomed?: boolean;
}) {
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
      <Text accessibilityRole="alert" style={{ color: "white", padding: 12 }}>
        Couldn’t play this moment. Try the browser link below.
      </Text>
    );
  return (
    <>
      <VideoView
        ref={view}
        player={player}
        contentFit={zoomed && !immersive ? "cover" : "contain"}
        nativeControls={false}
        style={{ width: "100%", flex: 1 }}
      />
      <View
        style={{
          flexDirection: "row",
          width: "100%",
          alignItems: "center",
          backgroundColor: immersive ? "#0a1b14b8" : "#152e25",
          ...(immersive
            ? {
                position: "absolute" as const,
                bottom: 0,
                paddingBottom: 12,
                paddingHorizontal: 18,
              }
            : {}),
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause" : "Play"}
          style={control}
          onPress={() => {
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
          accessibilityLabel="Playback position"
          accessibilityValue={{
            min: 0,
            max: Math.ceil(duration),
            now: Math.floor(current),
            text: time,
          }}
          accessibilityState={{ disabled: !enabled }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (enabled)
              player.seekBy(nativeEvent.actionName === "increment" ? 1 : -1);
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
              backgroundColor: "#728675",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: position * width,
                height: 5,
                borderRadius: 4,
                backgroundColor: "#caedbf",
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
          accessibilityLabel="Full screen"
          style={control}
          onPress={() => void view.current?.enterFullscreen()}
        >
          <Maximize size={18} color="white" />
        </Pressable>
      </View>
    </>
  );
}
