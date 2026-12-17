# Niblie

**A little closer, every day.** A private, self-hosted home for animal cameras,
profiles and recorded moments, with room for cats, goats and the rest of the family.
Niblie supports PETLIBRO camera feeders through a local bridge without replacing
firmware or changing feeding schedules.

![Sample household dashboard](docs/screenshots/web-overview.png)

## Included

- Next.js / React web app and React Native / Expo Android and iOS clients.
- Accounts, authenticator two-factor authentication, recovery codes and households.
- Family invitations, recipient-bound join links and optional SMTP delivery.
- Private camera snapshots, WebRTC negotiation, MP4 playback and thumbnails.
- Little moments filtered by device, animal or type, with reviewed labels and
  private share links that preserve login and household access checks.
- Animal profiles with birthday, measured weight history and charts.
- A private reference-photo library with browser and native mobile uploads.
- Per-device food selection, packaging photos, editable nutrition and local AI
  label-reading drafts with explicit review.
- A keyboard-friendly TV view and a separate synthetic preview at `/demo`.
- A pinned, checksum-verified installer for the community PETLIBRO camera bridge.

## Current limits

Real stock-firmware camera snapshots, 1080p live WebRTC and local recording
playback have been validated. Reference photos preserve the scene and proportions;
originals are retained privately, alongside resized display previews. No AI image
edits are applied.

**Cloud polling is stopped and disabled by default.** The experimental PETLIBRO
cloud login can invalidate a phone session. The worker stops on session expiry
and will never sign in again automatically. Do not enable it with an active
owner phone account until coexistence is verified. See
[troubleshooting](docs/TROUBLESHOOTING.md). Saved water readings can become stale;
local camera playback uses a separate connection.

Automatic local motion capture and an optional local animal-presence filter are
available, along with experimental individual identity suggestions from approved
gallery photos and confirmed moments. SD recording import, two-way camera audio
and food-intake estimation remain follow-up work. References update a private
example library; they do not fine-tune model weights.
AI is intended to run on the operator's own server. Recorded activity does not
measure meals or grams eaten. Do not infer intake from clip duration.

Initial account creation and authenticator enrollment use the web app. Native
builds need separate platform validation; a successful JavaScript export is not
an iOS device test. An app download alone does not configure the server, camera
UID, bridge or device binding.

## Start locally

Use Bun 1.4+ and Node.js 24 LTS.

```sh
cd apps/web
bun install --frozen-lockfile
cp .env.example .env.local
# Set a persistent, random BETTER_AUTH_SECRET of at least 32 characters.
mkdir -p data/recordings
bun run db:migrate
bun run dev
```

Open `http://localhost:3000`, create an account, enroll your authenticator and
save the recovery codes. Create a household in Settings. Its creator is the
owner. Configure SMTP_URL and SMTP_FROM to send family invitations, or copy a
recipient-bound invitation link. Use a reachable APP_PUBLIC_URL for invitations.

For mobile:

```sh
cd apps/mobile
bun install --frozen-lockfile
cp .env.example .env
# Set EXPO_PUBLIC_API_URL to your own reachable server URL.
bun start
```

A phone's `localhost` refers to the phone. Use your server's LAN address for
local development and HTTPS for remote access. Native HTTP development builds
require `NIBLIE_LOCAL_DEVELOPMENT=true` at prebuild time. Keep secrets out of
EXPO_PUBLIC variables. Add native modules through `bunx expo install`.

See the [roadmap](docs/ROADMAP.md), [food profiles](docs/food-profiles.md),
[bridge setup](docs/bridge.md), [architecture](docs/architecture.md),
[animal profiles](docs/animal-profiles.md) and [artwork](docs/niblie-artwork.md).
Keep camera bridge ports and all private data off the public internet.

## Validation

```sh
bun install --frozen-lockfile
bun run check
cd apps/web
bun run test:e2e
```

E2E tests build and start an isolated production server on port 3001 with a
separate database and media directories. Do not set TEST_BASE_URL to a production
instance: the integration tests create synthetic accounts and records.

The authenticated TV view is `/app/tv`; `/demo/tv` contains synthetic data.
Use `apps/web/public/brand/niblie-tv.png` for a launcher thumbnail.

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Report
vulnerabilities privately using [SECURITY.md](SECURITY.md).

Project source is MIT licensed. Manufacturer product images and bridge
components retain their own rights; see [asset credits](docs/ASSET_CREDITS.md).

Local experimental identity matching is described in [recognition](docs/recognition.md).
Approved photos and confirmed moments update its reference library; AI suggestions
remain separate from human labels and never trigger feeding.
