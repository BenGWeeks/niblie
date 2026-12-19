// The browser requests playlists and segments from the authenticated Niblie
// origin. No public ICE port or direct access to the bridge is needed.
export function playHttpsCamera(
  player: HTMLVideoElement,
  deviceId: string,
  onError: () => void,
  onAudio: () => void,
) {
  const url =
    "/api/v1/devices/" + encodeURIComponent(deviceId) + "/live/index.m3u8";
  let closed = false;
  let destroy: (() => void) | undefined;
  const fail = () => {
    if (!closed) onError();
  };
  const start = async () => {
    // Chromium advertises HLS support on some platforms but its native
    // demuxer may stop as soon as the live window moves. Prefer MSE.
    const { default: Hls } = await import("hls.js");
    if (closed) return;
    if (
      !Hls.isSupported() &&
      player.canPlayType("application/vnd.apple.mpegurl")
    ) {
      player.src = url;
      await player.play();
      return;
    }
    if (!Hls.isSupported()) return fail();
    const hls = new Hls({
      liveSyncDurationCount: 3,
      maxBufferLength: 6,
      backBufferLength: 0,
    });
    destroy = () => hls.destroy();
    hls.on(Hls.Events.ERROR, (_, event) => {
      if (event.fatal) fail();
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (!closed) void player.play().catch(fail);
    });
    hls.on(Hls.Events.BUFFER_CODECS, (_, tracks) => {
      if (!closed && tracks.audio) onAudio();
    });
    hls.attachMedia(player);
    hls.loadSource(url);
  };
  player.addEventListener("error", fail);
  void start().catch(fail);
  return () => {
    closed = true;
    player.removeEventListener("error", fail);
    destroy?.();
    player.removeAttribute("src");
    player.load();
  };
}
