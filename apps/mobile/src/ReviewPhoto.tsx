import { useTranslate } from "./language";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import {
  ArrowLeft,
  ArrowRight,
  Hand,
  ImageIcon,
  Scan,
  ZoomIn,
} from "lucide-react-native";
import { AnimalPhoto } from "./AnimalPhoto";
import { swipeDecision } from "./labels";

type Answer = "reject" | "confirm";

function SwipeHint({
  manual,
  save,
}: {
  manual: boolean;
  save: (decision: Answer) => void;
}) {
  const tr = useTranslate();

  const opacity = useAnimatedValue(1);
  const shift = useAnimatedValue(0);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let active = true;
    const motion = Animated.sequence([
      Animated.timing(shift, {
        toValue: -24,
        duration: 440,
        useNativeDriver: true,
      }),
      Animated.timing(shift, {
        toValue: 24,
        duration: 780,
        useNativeDriver: true,
      }),
      Animated.timing(shift, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }),
    ]);
    const fade = Animated.sequence([
      Animated.delay(4500),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]);
    void Promise.all([
      AccessibilityInfo.isReduceMotionEnabled(),
      AccessibilityInfo.isScreenReaderEnabled(),
    ])
      .then(([reduced, reader]) => {
        if (!active || reader || reduced) return;
        motion.start();
        if (!manual)
          fade.start(({ finished }) => {
            if (finished && active) setVisible(false);
          });
      })
      .catch(() => {
        /* Keep static tap targets on older devices. */
      });
    return () => {
      active = false;
      motion.stop();
      fade.stop();
    };
  }, [shift, opacity, manual]);
  if (!visible) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[styles.hint, { opacity }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg height="100%" width="100%">
          <Defs>
            <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#091b12" stopOpacity="0" />
              <Stop offset="0.56" stopColor="#091b12" stopOpacity=".64" />
              <Stop offset="1" stopColor="#091b12" stopOpacity=".82" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#scrim)" />
        </Svg>
      </View>
      <View style={styles.direction} pointerEvents="box-none">
        <Pressable
          style={styles.target}
          accessibilityRole="button"
          accessibilityLabel={tr("No, reject this photo suggestion")}
          onPress={() => save("reject")}
        >
          <ArrowLeft size={23} color="white" />
          <Text style={styles.guide}>{tr("No")}</Text>
        </Pressable>
        <View style={styles.dash} pointerEvents="none" />
        <Animated.View
          pointerEvents="none"
          style={{ transform: [{ translateX: shift }] }}
        >
          <Hand size={36} color="white" fill="#203b2d99" />
        </Animated.View>
        <View style={styles.dash} pointerEvents="none" />
        <Pressable
          style={styles.target}
          accessibilityRole="button"
          accessibilityLabel={tr("Yes, confirm this animal in the photo")}
          onPress={() => save("confirm")}
        >
          <Text style={styles.guide}>{tr("Yes")}</Text>
          <ArrowRight size={23} color="white" />
        </Pressable>
      </View>
      <Text pointerEvents="none" style={styles.guide}>
        {tr("Swipe the photo to answer")}
      </Text>
    </Animated.View>
  );
}

export function ReviewPhoto({
  id,
  target,
  locked,
  at,
  guide,
  save,
  onReady,
  reload,
}: {
  id: string;
  target: string;
  locked: boolean;
  at: string;
  guide: number;
  save: (decision: Answer) => void;
  onReady: (ready: boolean) => void;
  reload: () => void;
}) {
  const tr = useTranslate();

  const start = useRef<{ x: number; y: number } | null>(null);
  const offset = useAnimatedValue(0);
  const [scene, setScene] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(0);
  const path =
    "/api/v1/recordings/" +
    id +
    "/thumbnail?review=" +
    (scene ? "scene" : "animal") +
    "&target=" +
    encodeURIComponent(target);
  const ready = loaded === path && !failed && !locked;
  function reset() {
    start.current = null;
    Animated.spring(offset, {
      toValue: 0,
      useNativeDriver: true,
      overshootClamping: true,
      speed: 28,
    }).start();
  }
  return (
    <View style={styles.clip}>
      <Animated.View
        accessible
        accessibilityLabel={tr("Review this animal in the still")}
        accessibilityHint={tr(
          "Swipe left for no or right for yes, or use Show swipe guide for buttons.",
        )}
        accessibilityActions={[
          { name: "confirm", label: tr("Yes, confirm this photo") },
          { name: "reject", label: tr("No, try another match") },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (ready && (actionName === "confirm" || actionName === "reject"))
            save(actionName);
        }}
        style={[
          styles.image,
          {
            transform: [
              { translateX: offset },
              {
                rotate: offset.interpolate({
                  inputRange: [-160, 0, 160],
                  outputRange: ["-5deg", "0deg", "5deg"],
                  extrapolate: "clamp",
                }),
              },
            ],
          },
        ]}
        onStartShouldSetResponder={() => ready}
        onResponderGrant={({ nativeEvent: e }) => {
          offset.stopAnimation();
          start.current = { x: e.pageX, y: e.pageY };
        }}
        onResponderMove={({ nativeEvent: e }) => {
          if (!start.current || !ready) return;
          const dx = e.pageX - start.current.x,
            dy = e.pageY - start.current.y;
          if (
            Math.abs(dx) > 20 &&
            Math.abs(dx) > Math.abs(dy) &&
            hidden !== guide
          )
            setHidden(guide);
          offset.setValue(Math.abs(dx) > Math.abs(dy) ? dx : 0);
        }}
        onResponderTerminate={reset}
        onResponderRelease={({ nativeEvent: e }) => {
          const initial = start.current;
          reset();
          if (!ready || !initial) return;
          const decision = swipeDecision(
            e.pageX - initial.x,
            e.pageY - initial.y,
          );
          if (decision) save(decision);
        }}
      >
        <AnimalPhoto
          key={path}
          label={
            scene
              ? tr("Selected animal in the full photo")
              : tr("Animal close-up")
          }
          path={path}
          style={styles.image}
          fadeDuration={0}
          onReady={() => {
            setLoaded(path);
            onReady(true);
          }}
          onFailure={() => {
            setFailed(true);
            onReady(false);
          }}
        />
        <Animated.Text
          pointerEvents="none"
          style={[
            styles.tag,
            {
              right: 22,
              backgroundColor: "#a53632",
              opacity: offset.interpolate({
                inputRange: [-100, -22],
                outputRange: [1, 0],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          {tr("No")}
        </Animated.Text>
        <Animated.Text
          pointerEvents="none"
          style={[
            styles.tag,
            {
              left: 22,
              backgroundColor: "#246449",
              opacity: offset.interpolate({
                inputRange: [22, 100],
                outputRange: [0, 1],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          {tr("Yes")}
        </Animated.Text>
      </Animated.View>
      {failed ? (
        <View style={styles.failure}>
          <Text style={styles.guide}>
            {tr("This photo couldn’t be loaded.")}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.toggle}
            onPress={() => {
              setFailed(false);
              setLoaded("");
              reload();
            }}
          >
            <Text style={styles.caption}>{tr("Reload review")}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.tools} pointerEvents="box-none">
            <View pointerEvents="none" style={styles.toggle}>
              <ImageIcon size={16} color="white" />
              <Text style={styles.caption}>
                {tr("Still ·")} {at}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={!ready}
              hitSlop={4}
              onPress={() => {
                onReady(false);
                setLoaded("");
                setHidden(guide);
                setScene((v) => !v);
              }}
              style={styles.toggle}
            >
              {scene ? (
                <ZoomIn size={16} color="white" />
              ) : (
                <Scan size={16} color="white" />
              )}
              <Text style={styles.caption}>
                {scene ? tr("Close-up") : tr("Full frame")}
              </Text>
            </Pressable>
          </View>
          {ready && guide > hidden && (
            <SwipeHint key={guide} manual={guide > 1} save={save} />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    backgroundColor: "#142820",
  },
  image: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  tag: {
    position: "absolute",
    top: 70,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "white",
    color: "white",
    fontSize: 22,
    fontWeight: "800",
    paddingVertical: 7,
    paddingHorizontal: 17,
    overflow: "hidden",
  },
  tools: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 11,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
    alignItems: "center",
  },
  toggle: {
    flexShrink: 1,
    borderRadius: 23,
    backgroundColor: "#10271fdb",
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    paddingHorizontal: 12,
    minHeight: 39,
  },
  caption: { flexShrink: 1, fontSize: 13, fontWeight: "600", color: "white" },
  hint: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    paddingTop: 40,
    paddingBottom: 16,
    paddingHorizontal: 13,
    gap: 6,
  },
  direction: {
    width: "100%",
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  guide: {
    fontSize: 16,
    fontWeight: "700",
    color: "#fff",
    textAlign: "center",
  },
  target: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 46,
    minWidth: 60,
    justifyContent: "center",
  },
  dash: {
    height: 1,
    flex: 1,
    borderColor: "#ffffffa8",
    borderWidth: 1,
    borderStyle: "dashed",
  },
  failure: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#142820",
  },
});
