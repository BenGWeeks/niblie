// Keep server cursors chronological. Randomise only the visible page.
// A stable rank keeps the relative order when a reviewed item disappears.
export function shuffled<T extends { id: string }>(
  page: T[],
  seed: number,
  retry: (item: T) => boolean = () => false,
) {
  const rank = (id: string) => {
    let h = seed;
    for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0;
  };
  return page
    .map((item) => ({ item, rank: rank(item.id) }))
    .sort(
      (a, b) =>
        Number(retry(a.item)) - Number(retry(b.item)) || a.rank - b.rank,
    )
    .map((x) => x.item);
}
export type Claim = { claimed: boolean; waiting?: number };
export function watchReview(
  id: string,
  post: (path: string) => Promise<Claim>,
  receive: (answer: Claim) => void,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  async function refresh() {
    try {
      const answer = await post(
        "/api/v1/recordings/" + encodeURIComponent(id) + "/claim",
      );
      if (stopped) return;
      if (typeof answer.claimed === "boolean") receive(answer);
      if (answer.claimed === false) return;
    } catch {
      // Older servers and transient failures still protect saves by comparing labels.
    }
    if (!stopped) timer = setTimeout(refresh, 30000);
  }
  void refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
