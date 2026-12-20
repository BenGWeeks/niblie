export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startPhotoCleanup } = await import("./lib/photo-cleanup");
    startPhotoCleanup();
    const { startRecordingRetention } =
      await import("./lib/recording-retention");
    startRecordingRetention();
    const { startFeedAlerts } = await import("./lib/feed-push");
    startFeedAlerts();
  }
}
