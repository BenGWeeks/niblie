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
  useWindowDimensions,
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
import { usePinchZoom, ZoomReset } from "./ZoomSurface";
import { visibleOutline, zoomBox } from "./media-zoom";
import { AnimalPhoto } from "./AnimalPhoto";
import {
  reviewLayout,
  swipeDecision,
  swipeExitMs,
  swipeHintIdleMs,
  swipeProgress,
} from "../../web/src/lib/still-review";

type Answer = "reject" | "confirm";

function SwipeHint({
  immediate,
  compact,
  manual,
  save,
}: {
  immediate: boolean;
  compact: boolean;
  manual: boolean;
  save: (decision: Answer) => void;
}) {
  const tr = useTranslate();

  const { fontScale } = useWindowDimensions();
  const opacity = useAnimatedValue(1);
  const shift = useAnimatedValue(0);
  const [visible, setVisible] = useState(immediate);
  useEffect(() => {
    if (!visible) {
      const timer = setTimeout(() => {
        opacity.setValue(1);
        setVisible(true);
      }, swipeHintIdleMs);
      return () => clearTimeout(timer);
    }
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
  }, [shift, opacity, manual, visible]);
  if (!visible) return null;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.hint,
        compact && { paddingBottom: 6, paddingTop: 14, paddingHorizontal: 8 },
        { opacity },
      ]}
    >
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
      <View
        style={[styles.direction, compact && { gap: 3 }]}
        pointerEvents="box-none"
      >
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
          <Hand size={compact ? 23 : 36} color="white" fill="#203b2d99" />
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
      {!compact && fontScale < 1.35 && (
        <Text pointerEvents="none" style={styles.guide}>
          {tr("Swipe the photo to answer")}
        </Text>
      )}
    </Animated.View>
  );
}

export function ReviewPhoto({
  id,
  target,
  box,
  locked,
  at,
  guide,
  save,
  onReady,
  onAspect,
  play,
  reload,
}: {
  id: string;
  target: string;
  box: number[];
  locked: boolean;
  at: string;
  guide: number;
  save: (decision: Answer) => Promise<void>;
  onReady: (ready: boolean) => void;
  onAspect: (aspect: number) => void;
  play: () => void;
  reload: () => void;
}) {
  const tr = useTranslate();

  const start = useRef<{
    x: number;
    y: number;
    width: number;
    moved: boolean;
  } | null>(null);
  const answering = useRef(false);
  const [width, setWidth] = useState(0);
  const pinch = usePinchZoom();
  const progress = useAnimatedValue(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const { fontScale } = useWindowDimensions();
  const tight = width / fontScale < 278;
  const [scene, setScene] = useState(false);
  const [aspect, setAspect] = useState(0);
  const layout = reviewLayout(box, aspect, scene);
  const outline = layout && visibleOutline(layout.outline, pinch.zoom);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(0);
  const [dragging, setDragging] = useState(false);
  const path =
    "/api/v1/recordings/" +
    id +
    "/thumbnail?review=scene&overlay=client&target=" +
    encodeURIComponent(target);
  const ready = !!layout && !failed && !locked && width > 0;
  function reset() {
    start.current = null;
    setDragging(false);
    if (answering.current) return;
    if (reduced) progress.setValue(0);
    else
      Animated.spring(progress, {
        toValue: 0,
        useNativeDriver: true,
        overshootClamping: true,
        speed: 28,
      }).start();
  }
  function answer(choice: Answer) {
    if (!ready || answering.current) return;
    answering.current = true;
    setDragging(false);
    start.current = null;
    setHidden(guide);
    Animated.timing(progress, {
      toValue: choice === "confirm" ? 1 : -1,
      duration: reduced ? 0 : swipeExitMs,
      useNativeDriver: true,
    }).start();
    // The next target gets a fresh card. Restore this one if saving fails.
    void save(choice).finally(() => {
      answering.current = false;
      reset();
    });
  }
  const moving = reduced
    ? {
        opacity: progress.interpolate({
          inputRange: [-1, 0, 1],
          outputRange: [0, 1, 0],
        }),
      }
    : {
        transform: [
          {
            translateX: progress.interpolate({
              inputRange: [-1, 1],
              outputRange: [-width, width],
            }),
          },
        ],
      };
  return (
    <View
      style={styles.clip}
      onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
    >
      {(["reject", "confirm"] as const).map((action) => (
        <Animated.View
          key={action}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.answer,
            {
              backgroundColor: action === "reject" ? "#933b35" : "#246449",
              opacity: progress.interpolate({
                inputRange: action === "reject" ? [-0.24, -0.04] : [0.04, 0.24],
                outputRange: action === "reject" ? [1, 0] : [0, 1],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          <Text style={styles.tag}>
            {action === "reject" ? tr("No") : tr("Yes")}
          </Text>
        </Animated.View>
      ))}
      {/* The gesture surface stays put even after the image has left the screen. */}
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={tr("Review this animal in the still")}
        accessibilityHint={tr(
          "Swipe left for no or right for yes, or use Show swipe guide for buttons.",
        )}
        accessibilityActions={[
          { name: "activate", label: tr("Play moment") },
          { name: "confirm", label: tr("Yes, confirm this photo") },
          { name: "reject", label: tr("No, try another match") },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (!ready || answering.current) return;
          if (actionName === "confirm" || actionName === "reject")
            answer(actionName);
          else if (actionName === "activate") play();
        }}
        style={styles.image}
        onLayout={pinch.measure}
        onStartShouldSetResponder={() => ready && !answering.current}
        onResponderStart={(event) => {
          if (pinch.touch(event)) {
            start.current = null;
            progress.setValue(0);
            setHidden(guide);
          }
        }}
        onResponderEnd={(event) => {
          pinch.touch(event);
        }}
        // A modal parent can claim the responder as the second finger lands.
        onResponderTerminationRequest={(e) =>
          e.nativeEvent.touches.length < 2 && !pinch.owned()
        }
        onResponderGrant={(event) => {
          const e = event.nativeEvent;
          pinch.touch(event, true);
          setDragging(true);
          progress.stopAnimation();
          start.current = { x: e.pageX, y: e.pageY, width, moved: false };
        }}
        onResponderMove={(event) => {
          if (pinch.touch(event)) {
            start.current = null;
            progress.setValue(0);
            return;
          }
          const e = event.nativeEvent;
          const initial = start.current;
          if (!initial) return;
          if (!ready || initial.width !== width || e.touches.length !== 1)
            return reset();
          const dx = e.pageX - initial.x,
            dy = e.pageY - initial.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) > 8) initial.moved = true;
          const value = swipeProgress(dx, dy, width);
          if (Math.abs(value) > 0.1 && hidden !== guide) setHidden(guide);
          progress.setValue(value);
        }}
        onResponderTerminate={reset}
        onResponderRelease={({ nativeEvent: e }) => {
          const initial = start.current;
          if (
            pinch.owned() ||
            !ready ||
            !initial ||
            initial.width !== width ||
            e.touches.length
          )
            return reset();
          const dx = e.pageX - initial.x,
            dy = e.pageY - initial.y;
          const decision = swipeDecision(dx, dy, width);
          if (decision) return answer(decision);
          reset();
          if (!initial.moved && Math.max(Math.abs(dx), Math.abs(dy)) <= 8)
            play();
        }}
      >
        <Animated.View
          style={[styles.image, moving, { overflow: "hidden" }]}
          pointerEvents="none"
        >
          <AnimalPhoto
            key={path + ":" + attempt}
            label={
              scene
                ? tr("Selected animal in the full photo")
                : tr("Animal close-up")
            }
            path={path}
            style={
              layout
                ? [{ position: "absolute" }, zoomBox(layout.photo, pinch.zoom)]
                : [styles.image, { opacity: 0 }]
            }
            resizeMode="stretch"
            onAspect={(ratio) => {
              const next = reviewLayout(box, ratio, scene);
              if (!next) {
                setFailed(true);
                onReady(false);
                return;
              }
              setAspect(ratio);
              onAspect(next.aspect);
              onReady(true);
            }}
            fadeDuration={0}
            onFailure={() => {
              setFailed(true);
              onReady(false);
            }}
          />
          {outline && (
            <View pointerEvents="none" style={[styles.outline, outline]}>
              <View style={styles.innerRing} />
            </View>
          )}
        </Animated.View>
      </View>
      {failed ? (
        <View style={styles.failure}>
          <Text style={styles.guide}>
            {tr("This photo couldn’t be loaded.")}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.toggle}
            onPress={() => {
              setAttempt((a) => a + 1);
              setFailed(false);
              setAspect(0);
              reload();
            }}
          >
            <Text style={styles.caption}>{tr("Reload review")}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Animated.View
            style={[
              styles.tools,
              tight && { left: 5, right: 5, top: 5 },
              moving,
            ]}
            pointerEvents="box-none"
          >
            {pinch.zoomed ? (
              <ZoomReset zoom={pinch.zoom} reset={pinch.reset} />
            ) : (
              <View
                pointerEvents="none"
                style={[styles.toggle, tight && { paddingHorizontal: 8 }]}
              >
                {!tight && <ImageIcon size={16} color="white" />}
                <Text style={styles.caption}>
                  {!tight && tr("Still ·") + " "}
                  {at}
                </Text>
              </View>
            )}
            {layout?.canZoom && (
              <Pressable
                accessibilityRole="button"
                disabled={!ready}
                hitSlop={4}
                onPress={() => {
                  const next = reviewLayout(box, aspect, !scene);
                  if (!next) return;
                  onAspect(next.aspect);
                  setHidden(guide);
                  pinch.reset();
                  setScene((v) => !v);
                }}
                accessibilityLabel={scene ? tr("Close-up") : tr("Full frame")}
                style={[styles.toggle, tight && { paddingHorizontal: 12 }]}
              >
                {scene ? (
                  <ZoomIn size={16} color="white" />
                ) : (
                  <Scan size={16} color="white" />
                )}
                {!tight && (
                  <Text style={styles.caption}>
                    {scene ? tr("Close-up") : tr("Full frame")}
                  </Text>
                )}
              </Pressable>
            )}
          </Animated.View>
          {ready && !dragging && !pinch.zoomed && (
            <SwipeHint
              compact={width < 254 || (!!layout && width / layout.aspect < 210)}
              key={guide}
              immediate={guide > hidden}
              manual={guide > hidden && guide > 1}
              save={answer}
            />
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
  outline: {
    position: "absolute",
    borderWidth: 1,
    borderRadius: 9,
    borderColor: "#092d22",
    overflow: "hidden",
  },
  innerRing: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderRadius: 8,
    borderColor: "#b4ffaf",
  },
  answer: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  tag: {
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "white",
    color: "white",
    fontSize: 30,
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
  caption: {
    textAlign: "center",
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    color: "white",
  },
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
