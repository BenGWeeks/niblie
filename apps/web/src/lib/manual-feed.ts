// Wire format shared with the native client. No hardware identifiers leave the server.
type FeederModel = { kind: string; model?: string | null };

export function supportsLocalFeeding(device: FeederModel) {
  return device.kind === "feeder" && device.model === "PLAF103";
}

export function feederControlNote(device: FeederModel) {
  return device.kind === "camera-feeder" && device.model === "PLAF203"
    ? "The camera bridge provides video only. Niblie can’t dispense portions on this model."
    : null;
}

export type FeedOutcome =
  "sending" | "reported" | "short" | "failed" | "unknown";

export type FeedReceipt = {
  id: string;
  deviceId: string;
  requestedAt: string;
  requestedPortions: number;
  purpose: "manual" | "supervised" | "empty-test";
  reportedAt: string | null;
  estimatedGrams: number | null;
  reportedPortions: number | null;
  status: FeedOutcome;
  summary: string;
  needsCheck: boolean;
  checkedAt: string | null;
};

export type ScheduleSnapshot = {
  feedingPlans?: {
    label: string;
    time: string;
    days: string[];
    amount: number;
    unit: string;
  }[];
  capturedAt: string | null;
  nextFeedingTime: string | null;
  nextFeedingQuantity: number | null;
  portionUnit: string | null;
};

export type FeedReport = {
  deviceId: string;
  name: string;
  time: string;
  status: "failed" | "success";
  capturedAt: string | null;
  output?: { expected: number; actual: number; summary: string };
};

export function scheduledSummary(actual: number, expected: number) {
  if (actual === expected) return "Scheduled · " + portionLabel(actual);
  if (actual > expected)
    return (
      "Extra food reported · " + actual + " portions instead of " + expected
    );
  return actual === 0
    ? "Scheduled feed failed · no portions reported"
    : "Short scheduled feed · " + actual + " of " + portionLabel(expected);
}

export type FeedCheck = Pick<
  FeedReceipt,
  "deviceId" | "id" | "requestedAt" | "summary"
> & { name: string };

// Older servers return visible reports without an alert ID. Only offer
// dismissal for a specific report identified by the server.
export type FeedBanners = {
  checks?: (FeedCheck & { alertId?: string })[];
  alerts: (FeedReport & { alertId?: string })[];
  dismissed?: ((FeedCheck | FeedReport) & { alertId: string })[];
};

export function feedAlertTitle(
  report: FeedCheck | Pick<FeedReport, "name" | "time" | "output">,
  wallTime: (value: string) => string = (time) => time,
) {
  const summary =
    "requestedAt" in report
      ? report.summary
      : (report.output?.summary ??
        wallTime(report.time) + " feed reported failed");
  return report.name + " · " + summary;
}

// A privacy-safe reading of the paired output entity. checkedAt is when
// Home Assistant was queried, never a fabricated device heartbeat.
export type FeedLink = {
  state: "online" | "offline" | "unverified";
  checkedAt: string | null;
  lastOutput: { at: string; summary: string } | null;
};

export type FeedControls = {
  link?: FeedLink;
  supervisedUntil?: string;
  emptyHopper?: boolean;
  ready: boolean;
  reason: string;
  maxPortions: number;
  gramsPerPortion: number | null;
  history: FeedReceipt[];
};

export type FeedReview = {
  id: string;
  emptyHopper?: boolean;
  expires: number;
  portions: number;
  proof: string;
  deviceName: string;
  description: string;
};

export function gramsPerPortion(
  portion?: {
    samplePortions: number;
    sampleMilligrams: number | null;
    samplePieces: number | null;
  } | null,
  gramsPerPiece?: number | null,
) {
  if (!portion || portion.samplePortions <= 0) return null;
  const grams =
    portion.sampleMilligrams != null
      ? portion.sampleMilligrams / 1000
      : portion.samplePieces && gramsPerPiece
        ? portion.samplePieces * gramsPerPiece
        : 0;
  return grams > 0 && Number.isFinite(grams)
    ? grams / portion.samplePortions
    : null;
}

export function portionLabel(portions: number) {
  return portions + (portions === 1 ? " portion" : " portions");
}

export function receiptSummary(
  status: FeedOutcome,
  requested: number,
  reported: number | null,
) {
  switch (status) {
    case "sending":
      return "Waiting for the feeder";
    case "reported":
      return "Feeder reported " + portionLabel(requested);
    case "short":
      return (
        "Short feed · " +
        reported +
        " of " +
        portionLabel(requested) +
        " reported"
      );
    case "failed":
      return "Feed failed · no portions reported";
    case "unknown":
      return "Delivery unconfirmed";
  }
}
