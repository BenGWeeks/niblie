import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Scan } from "lucide-react-native";
import { useTranslate } from "./language";
import {
  adjust,
  anchor,
  fit,
  zoomBox,
  type Anchor,
  type Box,
  type Zoom,
} from "./media-zoom";

// Once the second finger has touched, the entire gesture belongs to zoom.
// Lifting the fingers separately must never become an answer or a tap.
export function usePinchZoom(scene?: Box) {
  const size = useRef({ width: 0, height: 0 });
  const gesture = useRef<{ start?: Anchor; owned: boolean }>({ owned: false });
  const current = useRef<Zoom>(fit);
  const [zoom, setZoom] = useState(fit);
  function update(next: Zoom) {
    current.current = next;
    setZoom(next);
  }
  function reset() {
    gesture.current = { owned: false };
    update(fit);
  }
  function measure({ nativeEvent: { layout } }: LayoutChangeEvent) {
    if (
      size.current.width !== layout.width ||
      size.current.height !== layout.height
    ) {
      size.current = { width: layout.width, height: layout.height };
      gesture.current = { owned: true };
      // Full frame centres the original scene in this viewport. Its old pan
      // limits no longer apply after rotation. Keep this gesture captured.
      if (scene && current.current.scale > 1) update(fit);
    }
  }
  function touch(
    { nativeEvent: { touches } }: GestureResponderEvent,
    begin = false,
  ) {
    const now = anchor(touches, size.current, current.current);
    if (begin)
      gesture.current = { owned: current.current.scale > 1, start: now };
    const g = gesture.current;
    if (touches.length > 1) g.owned = true;
    if (!g.owned) return false;
    if (
      !now ||
      !g.start ||
      now.count !== g.start.count ||
      (now.count === 2 && g.start.span < 2)
    )
      g.start = now;
    else update(adjust(g.start, now, scene));
    return true;
  }
  return {
    zoom,
    zoomed: zoom.scale > 1,
    touch,
    measure,
    reset,
    owned: () => gesture.current.owned,
  };
}

export function ZoomReset({ zoom, reset }: { zoom: Zoom; reset: () => void }) {
  const tr = useTranslate();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("Reset zoom")}
      style={s.reset}
      onPress={reset}
    >
      <Scan size={17} color="white" />
      <Text maxFontSizeMultiplier={1.25} style={s.text}>
        {Number(zoom.scale.toFixed(1))}×
      </Text>
    </Pressable>
  );
}

// A native ScrollView can intercept vertical movement as soon as a second
// finger lands, before React grants the child the responder. Let a pinch
// finish, including separate lifts, then immediately restore normal scrolling.
export function MediaScrollView(props: ComponentProps<typeof ScrollView>) {
  const [pinching, setPinching] = useState(false);
  return (
    <ScrollView
      {...props}
      scrollEnabled={!pinching && props.scrollEnabled !== false}
      onTouchStart={(e) => {
        setPinching(e.nativeEvent.touches.length > 1);
        props.onTouchStart?.(e);
      }}
      onTouchEnd={(e) => {
        if (!e.nativeEvent.touches.length) setPinching(false);
        props.onTouchEnd?.(e);
      }}
      onTouchCancel={(e) => {
        setPinching(false);
        props.onTouchCancel?.(e);
      }}
    />
  );
}

export function ZoomSurface({
  children,
  toggle,
  label,
  topRight,
  rightInset = 10,
}: {
  children: ReactNode;
  toggle?: () => void;
  label?: string;
  topRight?: ReactNode;
  rightInset?: number;
}) {
  const pinch = usePinchZoom();
  const start = useRef<{ x: number; y: number } | null>(null);
  const box = zoomBox(
    { left: "0%", top: "0%", width: "100%", height: "100%" },
    pinch.zoom,
  );
  return (
    <View style={s.area}>
      <View style={[s.layer, box]} pointerEvents="none">
        {children}
      </View>
      <View
        style={StyleSheet.absoluteFill}
        onLayout={pinch.measure}
        accessible={!!toggle}
        accessibilityRole="button"
        accessibilityLabel={label}
        onAccessibilityTap={toggle}
        // Observe taps without taking one-finger drags from a scrolling page.
        onTouchStart={(event) => {
          pinch.touch(event, true);
          const e = event.nativeEvent;
          start.current =
            e.touches.length === 1 ? { x: e.pageX, y: e.pageY } : null;
        }}
        onTouchMove={(event) => {
          pinch.touch(event);
          const e = event.nativeEvent;
          const p = start.current;
          if (
            e.touches.length > 1 ||
            (p && Math.hypot(e.pageX - p.x, e.pageY - p.y) > 8)
          )
            start.current = null;
        }}
        onTouchEnd={(event) => {
          pinch.touch(event);
          const e = event.nativeEvent;
          const p = start.current;
          start.current = null;
          if (
            p &&
            !e.touches.length &&
            Math.hypot(e.pageX - p.x, e.pageY - p.y) <= 8
          )
            toggle?.();
        }}
        onTouchCancel={() => {
          start.current = null;
        }}
        onStartShouldSetResponder={(e) =>
          pinch.zoomed || e.nativeEvent.touches.length >= 2
        }
        onMoveShouldSetResponder={(e) => e.nativeEvent.touches.length >= 2}
        onResponderGrant={() => true}
        onResponderTerminationRequest={(e) =>
          e.nativeEvent.touches.length < 2 && !pinch.owned()
        }
        onResponderTerminate={() => {
          start.current = null;
        }}
      />
      {(pinch.zoomed || topRight) && (
        <View style={{ position: "absolute", top: 8, right: rightInset }}>
          {pinch.zoomed ? (
            <ZoomReset zoom={pinch.zoom} reset={pinch.reset} />
          ) : (
            topRight
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  area: { width: "100%", height: "100%", overflow: "hidden" },
  layer: { position: "absolute" },
  reset: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#10271fea",
    paddingHorizontal: 13,
    minHeight: 44,
    borderRadius: 22,
  },
  text: {
    fontSize: 14,
    fontWeight: "600",
    color: "white",
    fontVariant: ["tabular-nums"],
  },
});
