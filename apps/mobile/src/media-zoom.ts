// Offsets are fractions of the viewport. The subject and its outline use
// the same mapping; the outline's stroke is never part of the image transform.
export type Zoom = { scale: number; x: number; y: number };
export type Point = { locationX: number; locationY: number };
export type Size = { width: number; height: number };
export const fit: Zoom = { scale: 1, x: 0, y: 0 };
const clamp = (v: number, low: number, high: number) =>
  Math.max(low, Math.min(high, v));
export function anchor(touches: readonly Point[], size: Size, zoom: Zoom) {
  const [a, b = a] = touches;
  if (!a || touches.length > 2 || size.width <= 0 || size.height <= 0) return;
  const x = (a.locationX + b.locationX) / (2 * size.width);
  const y = (a.locationY + b.locationY) / (2 * size.height);
  const span = Math.hypot(a.locationX - b.locationX, a.locationY - b.locationY);
  if (![x, y, span].every(Number.isFinite)) return;
  return { x, y, span, count: touches.length, zoom };
}
export type Anchor = NonNullable<ReturnType<typeof anchor>>;
export function adjust(start: Anchor, now: Anchor, scene?: Box): Zoom {
  const old = start.zoom;
  if (start.count !== now.count) return old;
  const scale =
    start.span > 0
      ? clamp((old.scale * now.span) / start.span, 1, 4)
      : old.scale;
  if (scale <= 1.015) return fit;
  // A full camera frame can be smaller than the card along one axis.
  // Keep it centred until it fills that axis, then allow panning to its edges.
  const constrain = (offset: number, extent?: Percent) => {
    if (!extent) return clamp(offset, 1 - scale, 0);
    const center = (1 - scale) / 2;
    const travel = Math.max(0, (scale * parseFloat(extent)) / 100 - 1) / 2;
    return clamp(offset, center - travel, center + travel);
  };
  return {
    scale,
    x: constrain(now.x - ((start.x - old.x) * scale) / old.scale, scene?.width),
    y: constrain(
      now.y - ((start.y - old.y) * scale) / old.scale,
      scene?.height,
    ),
  };
}

type Percent = `${number}%`;
export type Box = {
  left: Percent;
  top: Percent;
  width: Percent;
  height: Percent;
};
export function zoomBox(rect: Box, zoom: Zoom): Box {
  if (zoom.scale === 1) return rect;
  const axis = (v: Percent, offset = 0): Percent =>
    `${parseFloat(v) * zoom.scale + offset * 100}%`;
  return {
    left: axis(rect.left, zoom.x),
    top: axis(rect.top, zoom.y),
    width: axis(rect.width),
    height: axis(rect.height),
  };
}

// Draw the visible part of the subject even if a pinch takes the boundaries
// beyond the screen. Do not suggest a pet in a completely unrelated region.
export function visibleOutline(rect: Box, zoom: Zoom): Box | undefined {
  if (zoom.scale === 1) return rect;
  const frame = zoomBox(rect, zoom);
  const x = parseFloat(frame.left),
    y = parseFloat(frame.top);
  const left = Math.max(0, x),
    top = Math.max(0, y);
  const width = Math.min(100, x + parseFloat(frame.width)) - left;
  const height = Math.min(100, y + parseFloat(frame.height)) - top;
  if (width <= 0 || height <= 0) return;
  return {
    left: `${left}%`,
    top: `${top}%`,
    width: `${width}%`,
    height: `${height}%`,
  };
}
