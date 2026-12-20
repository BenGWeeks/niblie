// A device card can expand to include a long activity list. Only the video
// rectangle at its top should keep a stream open.
export type PreviewLayout = {
  cardTop?: number;
  offset?: number;
  height?: number;
};

export function visiblePreviews(
  layouts: Map<string, PreviewLayout>,
  top: number,
  height: number,
) {
  const visible: string[] = [];
  if (height <= 0) return visible;
  for (const [id, layout] of layouts) {
    const { cardTop, offset, height: size } = layout;
    if (cardTop == null || offset == null || !size) continue;
    const start = cardTop + offset;
    if (start < top + height && start + size > top) visible.push(id);
  }
  return visible;
}
