import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  use: {
    actionTimeout: 10000,
    navigationTimeout: 15000,
    baseURL: process.env.TEST_BASE_URL ?? "http://localhost:3001",
  },
  webServer: process.env.TEST_BASE_URL
    ? undefined
    : {
        command:
          "bun run db:migrate && bun run build && bun run start -- --hostname 127.0.0.1 --port 3001",
        url: "http://localhost:3001",
        reuseExistingServer: false,
        timeout: 120000,
        env: {
          DATABASE_URL: "file:./data/test.db",
          NIBLIE_NEXT_DIST_DIR: ".next-test",
          BETTER_AUTH_URL: "http://localhost:3001",
          // Invitations use a different local origin, as on a family member's phone.
          APP_PUBLIC_URL: "http://127.0.0.1:3001",
          SMTP_URL: "",
          SMTP_FROM: "",
          BETTER_AUTH_SECRET:
            "isolated-test-only-secret-keep-out-of-production-2026",
          ALLOW_SIGNUP: "true",
          TRUSTED_ORIGINS: "",
          CAMERA_STREAM_BINDINGS: "{}",
          LOCAL_FEEDER_FILE: "./data/test-feeder.local.json",
          DEVICE_DETAILS_FILE: "",
          BRIDGE_INGEST_TOKEN: "isolated-test-only-bridge-token-2026",
          RECORDINGS_DIR: "./data/test-recordings",
          PET_PHOTOS_DIR: "./data/test-pet-photos",
          PET_REFERENCE_DIR: "./data/test-pet-references",
          FOOD_PHOTOS_DIR: "./data/test-food-photos",
          PHOTO_CLEANUP_INTERVAL_MS: "1000",
          LOCAL_VISION_URL: "http://127.0.0.1:1",
        },
      },
  reporter: "list",
});
