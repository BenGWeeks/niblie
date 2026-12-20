import { createHash } from "node:crypto";

// An opaque reference is safe for an OS notification. It grants no access.
// Re-evaluate permission, household and current follows every time it is opened.
export function activityTarget(memberId: string, recordingId: string) {
  return createHash("sha256")
    .update(JSON.stringify(["activity-alert-v1", memberId, recordingId]))
    .digest("hex")
    .slice(0, 32);
}
