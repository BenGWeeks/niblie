import {
  index,
  primaryKey,
  sqliteTable,
  text,
  integer,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamp = (name: string) =>
  integer(name, { mode: "timestamp_ms" }).notNull();
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).default(
    false,
  ),
});
export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at"),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  activeOrganizationId: text("active_organization_id"),
});
export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp_ms",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp_ms",
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});
export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});
export const twoFactor = sqliteTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  verified: integer("verified", { mode: "boolean" }).default(true),
  failedVerificationCount: integer("failed_verification_count").default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
});
export const organization = sqliteTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: timestamp("created_at"),
  metadata: text("metadata"),
});
export const member = sqliteTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at"),
  },
  (t) => [uniqueIndex("member_org_user").on(t.organizationId, t.userId)],
);
export const invitation = sqliteTable("invitation", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role"),
  status: text("status").notNull(),
  expiresAt: timestamp("expires_at"),
  inviterId: text("inviter_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const pets = sqliteTable("pet", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  species: text("species").notNull(),
  sex: text("sex", { enum: ["unknown", "male", "female"] })
    .notNull()
    .default("unknown"),
  breed: text("breed"),
  identifyingFeatures: text("identifying_features"),
  color: text("color").notNull().default("#0f766e"),
  notes: text("notes"),
  weightKg: integer("weight_grams"),
  intakePlan: text("intake_plan", { mode: "json" }).$type<
    import("./intake").Plan
  >(),
  targetWeightGrams: integer("target_weight_grams"),
  photoFilename: text("photo_filename"),
  dateOfBirth: text("date_of_birth"),
  createdAt: timestamp("created_at"),
});
export const petPhotos = sqliteTable("pet_reference_photo", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  petId: text("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  originalFilename: text("original_filename"),
  originalMime: text("original_mime"),
  width: integer("width"),
  height: integer("height"),
  approved: integer("approved", { mode: "boolean" }).notNull().default(false),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const petWeights = sqliteTable("pet_weight", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  petId: text("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  grams: integer("grams").notNull(),
  datePrecision: text("date_precision").notNull().default("day"),
  measuredAt: timestamp("measured_at"),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const petNotes = sqliteTable("pet_note", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  petId: text("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  occurredOn: text("occurred_on").notNull(),
  body: text("body").notNull(),
  source: text("source").notNull(),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const userPreferences = sqliteTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  nostrUrl: text("nostr_url"),
  notificationSettings: text("notification_settings"),
  displaySettings: text("display_settings"),
});
export const devices = sqliteTable(
  "device",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    model: text("model"),
    location: text("location"),
    streamKey: text("stream_key").unique(),
    homeAssistantEntityId: text("home_assistant_entity_id"),
    routineRule: text("routine_rule", { mode: "json" }).$type<
      import("./routine-moments").RoutineRule
    >(),
    recordSightings: integer("record_sightings", { mode: "boolean" })
      .notNull()
      .default(false),
    recordMotion: integer("record_motion", { mode: "boolean" })
      .notNull()
      .default(false),
    recordedPreview: integer("recorded_preview", { mode: "boolean" })
      .notNull()
      .default(false),
    // Events at or before this time predate consent or were already imported.
    replayAfter: integer("replay_after", { mode: "timestamp_ms" }),
    lastDetectionCheck: integer("last_detection_check", {
      mode: "timestamp_ms",
    }),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    uniqueIndex("device_home_assistant_entity").on(
      table.householdId,
      table.homeAssistantEntityId,
    ),
  ],
);
export const homeAssistantConnections = sqliteTable(
  "home_assistant_connection",
  {
    householdId: text("household_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    encryptedToken: text("encrypted_token").notNull(),
    updatedAt: timestamp("updated_at"),
  },
);

// Keep only the newest observed scheduled output per paired device. A later
// manual feed must not erase a scheduled failure when the HA event changes.
export const scheduledOutputs = sqliteTable("scheduled_output", {
  deviceId: text("device_id")
    .primaryKey()
    .references(() => devices.id, { onDelete: "cascade" }),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  pairing: text("pairing").notNull(),
  eventKey: text("event_key").notNull(),
  reportedAt: timestamp("reported_at"),
  expected: integer("expected").notNull(),
  actual: integer("actual").notNull(),
});

// Claim a confirmed request before contacting the feeder. Keep the result even
// if the requesting account or its current food assignment is later removed.
export const manualFeeds = sqliteTable(
  "manual_feed",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    requestedBy: text("requested_by").references(() => user.id, {
      onDelete: "set null",
    }),
    requestedAt: timestamp("requested_at"),
    requestedPortions: integer("requested_portions").notNull(),
    purpose: text("purpose", { enum: ["manual", "supervised", "empty-test"] })
      .notNull()
      .default("manual"),
    reportedAt: integer("reported_at", { mode: "timestamp_ms" }),
    estimatedMilligrams: integer("estimated_milligrams"),
    status: text("status", {
      enum: ["sending", "reported", "short", "failed", "unknown"],
    }).notNull(),
    reportedPortions: integer("reported_portions"),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
    checkedBy: text("checked_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("manual_feed_household_time").on(t.householdId, t.requestedAt),
    index("manual_feed_device_time").on(t.deviceId, t.requestedAt),
  ],
);
export const recordings = sqliteTable(
  "recording",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    petId: text("pet_id").references(() => pets.id, { onDelete: "set null" }),
    petIds: text("pet_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    animalReview: text("animal_review", {
      enum: ["unidentified", "animals", "none"],
    })
      .notNull()
      .default("unidentified"),
    filename: text("filename").notNull(),
    startedAt: timestamp("started_at"),
    durationSeconds: integer("duration_seconds").notNull(),
    source: text("source").notNull(),
    routineRule: text("routine_rule", { mode: "json" }).$type<
      import("./routine-moments").RoutineRule
    >(),
    routineMatch: integer("routine_match", { mode: "boolean" })
      .notNull()
      .default(false),
    cameraEvents: text("camera_events", { mode: "json" })
      .$type<import("./camera-events").CameraKind[]>()
      .notNull()
      .default([]),
    recognition: text("recognition", { mode: "json" }).$type<
      import("./types").IdentityRecognition
    >(),
    frameLabels: text("frame_labels", { mode: "json" })
      .$type<
        {
          index: number;
          seconds: number;
          label: string;
          source: "ai" | "human";
        }[]
      >()
      .notNull()
      .default([]),
    bowlEstimates: text("bowl_estimates", { mode: "json" }).$type<
      import("./intake").Sample
    >(),
    estimatedGrams: integer("estimated_grams"),
    confidence: integer("confidence_percent"),
    reviewed: integer("reviewed", { mode: "boolean" }).notNull().default(false),
    identityReviewedBy: text("identity_reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    identityReviewedAt: integer("identity_reviewed_at", {
      mode: "timestamp_ms",
    }),
  },
  (t) => [index("recording_household_time").on(t.householdId, t.startedAt)],
);

export const telemetry = sqliteTable("device_telemetry", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  deviceId: text("device_id")
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" }),
  capturedAt: timestamp("captured_at"),
  day: text("day").notNull(),
  source: text("source").notNull(),
  online: integer("online", { mode: "boolean" }),
  waterPercent: integer("water_percent"),
  todayWaterMl: integer("today_water_ml"),
  todayDrinkCount: integer("today_drink_count"),
});

export const foods = sqliteTable("food", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  brand: text("brand"),
  flavour: text("flavour"),
  nutrition: text("nutrition", { mode: "json" })
    .$type<import("./food-nutrition").FoodNutrition>()
    .notNull()
    .default({}),
  createdAt: timestamp("created_at"),
});
export const foodCalibrations = sqliteTable("food_calibration", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  foodId: text("food_id")
    .notNull()
    .references(() => foods.id, { onDelete: "cascade" }),
  sampleMilligrams: integer("sample_milligrams").notNull(),
  samplePieces: integer("sample_pieces").notNull(),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const deviceFoods = sqliteTable("device_food", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  deviceId: text("device_id")
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" }),
  foodId: text("food_id")
    .notNull()
    .references(() => foods.id, { onDelete: "cascade" }),
  calibrationId: text("calibration_id").references(() => foodCalibrations.id, {
    onDelete: "set null",
  }),
  portionCalibrationId: text("portion_calibration_id").references(
    () => portionCalibrations.id,
    { onDelete: "set null" },
  ),
  startsAt: timestamp("starts_at"),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});
export const portionCalibrations = sqliteTable("portion_calibration", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  deviceId: text("device_id")
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" }),
  foodId: text("food_id")
    .notNull()
    .references(() => foods.id, { onDelete: "cascade" }),
  samplePortions: integer("sample_portions").notNull(),
  sampleMilligrams: integer("sample_milligrams"),
  samplePieces: integer("sample_pieces"),
  notes: text("notes"),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});
export const trainingLease = sqliteTable("training_lease", {
  recordingId: text("recording_id")
    .primaryKey()
    .references(() => recordings.id, { onDelete: "cascade" }),
  memberId: text("member_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const recordingCleanup = sqliteTable("recording_cleanup", {
  id: text("id").primaryKey(),
  filename: text("filename").notNull(),
  queuedAt: timestamp("queued_at"),
});
export const recordingSettings = sqliteTable("recording_settings", {
  householdId: text("household_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  retentionDays: integer("retention_days").notNull().default(30),
  protectedBefore: integer("protected_before", { mode: "timestamp_ms" }),
  motionSensitivity: text("motion_sensitivity", {
    enum: ["low", "medium", "high"],
  })
    .notNull()
    .default("medium"),
});
export const foodPhotos = sqliteTable("food_photo", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  foodId: text("food_id")
    .notNull()
    .references(() => foods.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["front", "label"] }).notNull(),
  filename: text("filename").notNull(),
  originalFilename: text("original_filename").notNull(),
  originalMime: text("original_mime").notNull(),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
});

// Intentionally independent of household/photo foreign keys: cleanup survives deletion.
export const foodPhotoCleanup = sqliteTable("food_photo_cleanup", {
  id: text("id").primaryKey(),
  filename: text("filename").notNull(),
  createdAt: timestamp("created_at"),
  attempts: integer("attempts").notNull().default(0),
  lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
});

// Each device has one current scheduled report and can have one pending
// manual check. Dismissal belongs to a membership, never to the feeder.
export const feedAlertDismissals = sqliteTable(
  "feed_alert_dismissal",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["manual", "scheduled"] }).notNull(),
    alertId: text("alert_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.deviceId, t.kind] })],
);

// A membership ends when someone leaves a home. Rejoining starts with no follows.
// Keep the start time of each selection to avoid alerting on older recordings.
export const activityFollows = sqliteTable("activity_follow", {
  cameraTypes: text("camera_types", { mode: "json" })
    .$type<import("./camera-events").CameraTimes>()
    .notNull()
    .default({}),
  memberId: text("member_id")
    .primaryKey()
    .references(() => member.id, { onDelete: "cascade" }),
  pets: text("pets", { mode: "json" })
    .$type<Record<string, number>>()
    .notNull(),
  devices: text("devices", { mode: "json" })
    .$type<Record<string, number>>()
    .notNull(),
});

export const feedSubscriptions = sqliteTable("feed_subscription", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => session.id, { onDelete: "cascade" }),
  householdId: text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  pushToken: text("push_token").notNull().unique(),
  seen: text("seen").notNull(),
  activitySeen: text("activity_seen").notNull().default("[]"),
  subscribedAt: timestamp("subscribed_at"),
});
