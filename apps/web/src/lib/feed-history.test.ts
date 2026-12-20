import { expect, test } from "bun:test";
import { receipt } from "./feed-history";
import type { manualFeeds } from "./schema";

const claim: typeof manualFeeds.$inferSelect = {
  id: "request",
  householdId: "family",
  deviceId: "feeder",
  requestedBy: "owner",
  requestedAt: new Date("2026-01-01T10:00:00Z"),
  requestedPortions: 1,
  reportedPortions: 1,
  status: "unknown",
  purpose: "empty-test",
  estimatedMilligrams: 8000,
  completedAt: new Date("2026-01-01T10:00:15Z"),
  reportedAt: new Date("2026-01-01T10:00:20.429Z"),
  checkedAt: null,
  checkedBy: null,
};

test("a late dry-run observation neither counts food nor clears the original inspection hold", () => {
  expect(receipt(claim)).toMatchObject({
    summary: "Empty hopper test · 1 cycle reported late",
    purpose: "empty-test",
    needsCheck: true,
    status: "unknown",
    estimatedGrams: null,
    checkedAt: null,
    reportedAt: "2026-01-01T10:00:20.429Z",
  });
  expect(
    receipt({ ...claim, reportedAt: null, reportedPortions: null }).summary,
  ).toBe("Empty hopper test · cycle unconfirmed");
  expect(
    receipt({
      ...claim,
      completedAt: new Date("2026-01-01T10:00:21Z"),
      status: "reported",
    }),
  ).toMatchObject({
    summary: "Empty hopper test · 1 cycle reported",
    estimatedGrams: null,
  });
});

test("ordinary receipts keep their weight estimate and interrupted requests never resend", () => {
  expect(
    receipt({ ...claim, purpose: "manual", status: "reported" }),
  ).toMatchObject({
    summary: "Feeder reported 1 portion",
    estimatedGrams: 8,
    needsCheck: false,
  });
  const sending = {
    ...claim,
    reportedAt: null,
    reportedPortions: null,
    completedAt: null,
    status: "sending" as const,
  };
  expect(
    receipt({ ...sending, requestedAt: new Date(Date.now() - 65000) }).status,
  ).toBe("sending");
  expect(
    receipt({ ...sending, requestedAt: new Date(Date.now() - 95000) }),
  ).toMatchObject({ status: "unknown", needsCheck: true });
});
