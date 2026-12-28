# Niblie

**A little closer, every day.** A private, self-hosted home for animal cameras,
profiles and recorded moments, with room for cats, goats and the rest of the family.
Niblie supports PETLIBRO camera feeders through a local bridge without replacing
firmware or changing feeding schedules.

![Sample household dashboard](docs/screenshots/web-overview.png)

Explore the [standalone product website](site/README.md) in English, French,
Spanish or Hungarian. It uses fictional examples and runs without a server.

## Included

- Next.js / React web app and React Native / Expo Android and iOS clients.
- Invitation-only family accounts with authenticator two-factor authentication and recovery codes.
- Family invitations, recipient-bound join links and optional SMTP delivery.
- Live cameras over WebRTC or authenticated HTTPS, private snapshots, MP4 playback and thumbnails.
- Little moments filtered by device, animal or type, with reviewed labels and
  private share links that preserve login and household access checks.
- Animal profiles with birthday, measured weight history and charts.
- A private photo library with upload, approval and per-photo retry on mobile.
- Swipe review, editable pet labels and playback on the web and in the phone app.
- Per-device food selection, packaging photos, editable nutrition and local AI
  label-reading drafts with explicit review.
- A keyboard-friendly TV view and a separate synthetic preview at `/demo`.
- A pinned, checksum-verified installer for the community PETLIBRO camera bridge.

## Exploring a day on the web

On Home, switch between **Pets** and **Devices** to regroup the timeline. The selected
moment and time range stay in place. A shared sighting appears on each pet’s
row and counts once in the day’s total. Sparkles mark AI suggestions. Clips
without a named pet appear under **Other moments**.

| View                  | Timeline                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                  | Starts with **Pets** across all cameras on the selected date. The event filter below the timeline applies to both the lanes and the grid.            |
| Pets → pet profile    | Shows only that pet’s sightings, grouped by device. Open a moment to correct the identification.                                                     |
| Devices → device name | Shows activity on that device, grouped by pet, with a row for other movement. Dashed lines mark scheduled feed times when a saved plan is available. |

Device details open on the current calendar day in your chosen time zone.
Choose a date to see that day's moments, manual feed reports and scheduled
feed times. The website also offers **Last 24 hours** for activity across
midnight. The **Saved moments** filters below the timeline have their own
date range.

Select a marker to preview a moment, then select the preview image to play it.
A numbered badge groups nearby moments. Selecting a badge marked **5**
shows all five playable thumbnails below the lanes. Pick a thumbnail to play
it or use the left and right arrow keys to move between clips. Choose
**All moments** or press Escape to return to the day.

Choose **Full day** (**24 hours** on Devices), **6 hours**, **1 hour** or
**15 min** to zoom around the selected moment. The arrows beside the time range
move to adjacent windows. Home and pet profiles use the date picker and your
chosen time zone.

### Review and summaries

Open **AI Training** on the web or in the phone app.
Identify just the outlined animal in the photo. On a phone, each photo fills
the same space as you swipe. Choose **Full frame** to see the whole scene or
pinch to zoom in. Watch the clip for context. A second pet in the clip may
have a separate suggestion. Swipe right to confirm the photo or left to reject
the name. On a phone, tap **?** to bring the arrows back and tap an arrow instead
of swiping. Tap the suggested name to see the visual match score. Choose
**Different pet** to pick from profile photos, or **Skip** to move on.
Older moments with no saved review photo use an explicit whole-clip review.
The count includes suggestions beyond the first 100. Skipping leaves a
suggestion waiting for review. If someone else updates a moment first, Niblie
refreshes the labels so you can check them before saving again.

After a rejection, the local worker can suggest another match for the same
animal in the same frame. A rejected name stays excluded for that target.
Approved photos and reviewed examples can become
[recognition references](docs/recognition.md).
On mobile, open a pet’s **Training photos** to approve a new photo or retry
an upload. Select **View moment** to watch an individual sighting.

Pet profiles separate daily activity from health and nutrition. Confirmed
sightings and recorded weights supply the figures. Local AI can highlight
relevant observations. Food calibration uses a measured sample weight and
biscuit count. A feeder visit alone cannot establish how much a pet ate.

### Storage and alerts

Under **Settings → Household → Recording settings**, owners and admins can
choose **1–365 days** of [camera retention](docs/bridge.md#camera-retention).
The default is **30 days**. When upgrading an existing installation to the default
policy, older recordings are held until an administrator checks **Apply this
limit to older moments too** and confirms the change in Settings.
Expiry permanently removes registered clips,
reviews, thumbnails and keyframes. Uploaded pet and food photos are separate.

Home keeps feeding problems above the selected day. A paired PLAF103 can
report actual and expected portions even while manual dispensing is locked.
A dated local report can replace an older saved failure. A manual feed or
a lost connection cannot clear a scheduled warning. Old water readings show
their date so you can tell when the fountain last reported.

Choose **Dismiss** on Home or Devices to hide a single feeding alert across
your signed-in devices. Use **Undo** straight away, or **Restore** under
**Settings → Notifications → Dismissed alerts** on mobile or **Notifications → Dismissed alerts**
on the web while the report is current. Other household members still see it.
New reports can alert you again. Dismissing leaves the feed history, required
bowl checks and phone notification preferences unchanged.

In **Notifications**, choose individual pets or cameras to follow. Save your
selection to see recent matching moments from the last day. A clip matching
both a pet and a camera appears once. AI suggestions are marked for review.
Choose motion, animal, person or vehicle alerts separately for each camera.
Following a camera leaves its recording mode unchanged. When you tap a recent
phone notification, Niblie can open the live camera. Older alerts and
recorded-event cameras take you to the saved moment when available.

[Phone alerts](docs/bridge.md#failed-feed-alerts) are off by default. Choose
your follows or feeding problems, then enable alerts on each phone. Local
checks run every minute with Niblie open. Background checks depend on the
phone and can be delayed or skipped. An operator can also configure Expo
push delivery. Quiet hours use your chosen time zone and skip delivery.

### Manual feeding on the PLAF103

[Local manual feeding](docs/local-feeding.md) is off by default. With a paired
PLAF103, a configured Home Assistant action and an explicit server binding,
owners and admins can choose portions, review the estimated weight and confirm
a single request on web or mobile. Niblie keeps a receipt and blocks further
requests when delivery is uncertain. Home shows manual feeds separately from
animal sightings. The camera bridge alone cannot control the motor.

The optional [PLAF103 monitoring link](services/plaf103-link/README.md)
passes status reports and schedule acknowledgements during setup. It blocks
motor commands even when a Home Assistant feed action is present.

Open **Connection details** to see the paired feeder’s availability, the
last successful status check and the last output reported by Home Assistant.
Choose **Devices → View feeding schedule** on a phone or open **Feeding
schedule** on the web device page. Both show a dated, read-only copy.
Niblie cannot retrieve or edit the full onboard plan through this integration.

In a supervised test with an empty PLAF103, Niblie sent one signed request.
The feeder reported one cycle about 20 seconds later. The link returned to
monitoring. Food delivery and the onboard schedule still need verification.

The **PLAF203 camera feeder** can stream locally even while its Wi-Fi light
flashes. On a unit with saved firmware version 3.1.59, the feeder rejected
the local server certificate before it could receive commands. Niblie keeps
manual feeding unavailable on this model and has no cloud fallback.
[Check connection options and offline schedules](docs/local-feeding.md#camera-feeders-and-shared-dns)
before changing any shared DNS settings.

## Current limits

Real stock-firmware camera snapshots, 1080p live WebRTC and local recording
playback have been validated. Reference photos preserve the scene and proportions.
Originals are retained privately, alongside resized display previews. No AI image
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
example library without fine-tuning model weights. AI cannot trigger feeding.
AI is intended to run on the operator's own server. Recorded activity does not
measure meals or grams eaten. Do not infer intake from clip duration.

The first owner is created on the server. Invited family members finish setup
in a browser and can then sign in on mobile. Native builds need separate
platform validation. An app download alone does not configure the server,
camera UID, bridge or device binding.

### Versions and settings

Open **Settings** to see the web app version. On Android and iPhone the same
page shows the installed app version and build number, plus the connected web
app version when the server provides it. These versions can differ. To include
the short Git revision in a self-hosted build, run
`NIBLIE_REVISION=$(git rev-parse HEAD) docker compose build web` from a clean
checkout. You can also find the phone build on the server connection screen
before you sign in.

On the web, open **Settings → Notifications** for feeding alerts, quiet hours
and pet or camera activity. **Profile, dates and time zone** opens your personal
preferences. Both apply to your account. Choose the server and enable background
checks or notification permissions on each phone. On the web, the address you
open selects the server.

### Languages and phone installation

Choose **English**, **Français**, **Español** or **Magyar** on the web sign-in
page or in Settings. The mobile app offers the same choice before connecting
to a server and in Settings. The preference stays on that browser or device.
Names, notes and existing AI-generated text are kept as written.

Open the sign-in page on a phone to download the signed Android APK or open
TestFlight on an iPhone. Family invitations show both downloads on any device,
so you can check the options before sharing a link with a relative.
The **Open Niblie** link launches the installed app.
For the first connection, tap the server address to copy it and paste it into
Niblie. New members first finish their invitation and authenticator setup in
the browser. Giving someone the app does not grant household access.

The Android link targets a verified GitHub release. To pin a different signed
APK, set `NIBLIE_ANDROID_RELEASE` to its existing tag. Until a public iOS beta
is available, iPhone users need a separate invitation from TestFlight.
Operators with an approved public beta can set `TESTFLIGHT_JOIN_URL` to its
public Apple join URL. Restart the web service to pick up either change. Keep
personal tester links private.
The web sign-in and invitation flows remain available on both platforms.

## Start locally

Use Bun 1.4+ and Node.js 24 LTS.

```sh
cd apps/web
bun install --frozen-lockfile
cp .env.example .env.local
# Set a persistent, random BETTER_AUTH_SECRET of at least 32 characters.
mkdir -p data/recordings
bun run db:migrate
# Only on a new, empty installation
bun run setup:owner "Your name" "you@example.org" "Family home"
bun run dev
```

The setup command prompts for a password and creates the owner and household
together. It refuses to run if a user or household already exists. For an empty
Compose installation, run `docker compose exec web bun run setup:owner "Your name" "you@example.org" "Family home"`
from the repository root after the web container has migrated its database.
**Skip this step on an existing installation.**

After updating a Compose installation with a camera recorder, run the
[camera deployment check](docs/bridge.md#check-a-compose-deployment) to
verify the private video connection and frame decoding.

Open `http://localhost:3000`, sign in, set up your authenticator and save the
recovery codes. The site opens at sign-in for visitors. The separate `/demo`
routes show sample data only.

### Two-factor enrolment policy

By default, every account must enrol before accessing a household. For an
isolated server containing only synthetic data, set `NIBLIE_REQUIRE_2FA=false`
in the web service environment and recreate that service. This applies to the
entire server. Keep it unset on a real household server. Any other value
requires enrolment. Never set this in the phone build.

Sign-in, invitation checks, household membership and role checks still apply.
Enrolled users still need their second factor. Other users can enrol under
**Settings → Account security** or at `/security`. Removing the setting and
recreating the web service restores mandatory enrolment on the next protected request.
Use a mobile build containing the policy change. Older clients may still
require setup locally. Physical feed confirmation retains its enrolment check.

### Install Niblie in Microsoft Edge

In the Edge profile you use for your household, open Niblie at its HTTPS
address. On the computer running Niblie, you can also use
`http://localhost:3000`. Select the app icon in the address bar and choose
**Install**.

The app opens Home in its own window and uses that profile’s sign-in and
two-factor checks. It needs a connection to the Niblie server. If you move
from localhost to a household domain, install the app again at the new address.

### Inviting family members

For a hosted installation, point both `APP_PUBLIC_URL` and `BETTER_AUTH_URL`
at the same reachable HTTPS origin, for example `https://niblie.example.com`.
Compose reads these values from `.env.runtime`. The public address is trusted for
sign-in requests, so use a domain you control. Keep the same database and
`BETTER_AUTH_SECRET` when moving an existing installation. After switching
addresses, copy the link again. A link already sent still uses the old host.

1. An owner or admin opens **Settings → Household → Family & sharing**, enters
   the recipient’s email address and access level, then selects **Invite**.
   Set `SMTP_URL` and `SMTP_FROM` for email delivery or use **Copy link**.
2. Send the link privately to the intended recipient. They open it in a browser
   and choose **Set up family access** with the invited email address, or **Sign in**
   if they already have an account. Only a current, unused invitation for that
   address allows setup. The server enforces this on direct registration requests too.
3. Each new user confirms their password, scans the QR code with their own
   authenticator or enters the setup key manually, verifies a six-digit code
   and saves the recovery codes. Choose **Return to invitation → Join household**.
4. To replace a pending invitation, select the trash icon beside **Copy link**
   and confirm. The old link stops working. Check the address and access level
   before pressing **Invite** again. Cancellation never removes a member who
   has already joined.

`ALLOW_SIGNUP=false` pauses account setup even for invited relatives. Existing
accounts can still sign in and accept invitations. Setting it to `true` or
leaving it unset allows invited setup only. There is no open sign-up mode.

### Mobile

The phone app has the same five tabs as the website. **Home** shows the
selected day. **Devices** opens live cameras and feeder details. **Pets**
lists individual profiles, **AI Training** lets you review suggestions and
**Settings** includes phone alerts.

Tap the date on Home to choose a day. Switch between **Pets** and **Devices**
to see where each pet appeared or who visited a particular camera. Select a
numbered marker to show the matching clips. **Clear** returns to the day.
Use **Browse recent moments** for the full list. Tap a device name to open
its details, controls and daily activity in the app. On a pet profile, the
timeline and clips are already filtered to that pet.

In **Devices**, cameras show muted previews on their cards. **Live** means video.
**Live images** means a Home Assistant camera refreshes its image about every
two seconds. If video fails and only a snapshot is available, the card says
**Still image**. Previews pause when you scroll them out of view, open a
camera or leave the app. [See both kinds of preview on the Devices screen](docs/screenshots/android-camera-previews.png).

Tap a preview and turn your phone sideways for full-screen viewing.
Turn it upright to bring back the camera name and controls.
Tap **×** in landscape or **Close** in portrait to return to Devices. If the
screen stays upright, check that your phone allows screen rotation.

Saved videos use the full available width in portrait. Drag along the time
bar to seek. Tap a playing video to show or hide its controls. During photo
review, tap the magnifier to zoom in or see the full frame again. Rotate
during playback for a larger view.

| Pets                                                                | Devices                                                                | Five moments in one group                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Home with a lane for each pet](docs/screenshots/android-pets.png) | ![Device lanes for the same day](docs/screenshots/android-devices.png) | ![Five playable clips for the selected pet](docs/screenshots/android-group.png) |

These screenshots use a sample household and generated test video.
For remote viewing, update the [camera server](docs/bridge.md#remote-playback)
as well as the phone app.

#### Install on Android

Download the signed APK from [Niblie releases](https://github.com/BenGWeeks/niblie/releases)
on your Android phone. Open the download and choose **Install** for the first
release or **Update** for later versions. The public package is `org.niblie.app`.
If you already use a development build with a different package name, keep it
installed until you have signed in to the public app.

Enter your household’s HTTPS address and sign in with your existing account
and authenticator. The APK contains no household server address. Your server
must be reachable from the phone. Installing the app does not set up a server,
a household account or push delivery.

[Android build and signing instructions](docs/android-release.md)

#### Run a development build

```sh
cd apps/mobile
bun install --frozen-lockfile
cp .env.example .env
# Optional. Set EXPO_PUBLIC_API_URL to your own reachable server URL.
bun start
```

A saved server address takes priority over `EXPO_PUBLIC_API_URL`. If neither is
set, the app asks for the family website before sign-in. Enter the server origin
without the invitation path. For a preconfigured family build, set
`EXPO_PUBLIC_API_URL` in the build environment.

A phone's `localhost` refers to the phone. Use your server's LAN address for
local development and HTTPS for remote access. Native HTTP development builds
require `NIBLIE_LOCAL_DEVELOPMENT=true` at prebuild time. Keep secrets out of
EXPO_PUBLIC variables. Add native modules through `bunx expo install`.

After joining in your browser, return to the app and select **I’ve joined · check
again** if needed. The verification screen accepts an authenticator code or a
recovery code. Use **Sign out** to change accounts.

See [Home Assistant setup](docs/home-assistant.md), the [roadmap](docs/ROADMAP.md), [food profiles](docs/food-profiles.md),
[bridge setup](docs/bridge.md), [architecture](docs/architecture.md),
[animal profiles](docs/animal-profiles.md) and [artwork](docs/niblie-artwork.md).
Keep camera bridge ports and all private data off the public internet.

If an upgrade left an existing account without any household, the server
operator can run `bun run setup:owner --attach-existing "you@example.org" "Family home"`
locally. Verify the intended account first. This grants it ownership of the
first household, preserves its credentials and requires normal two-factor setup.
The command refuses to run if any household already exists.

## Validation

GitHub Actions runs Prettier, ESLint with zero warnings, TypeScript, the
feeder link checks, unit tests, production browser tests and both Expo
exports on pushes and pull requests. Use `bun run format` after staging
your edits to apply formatting. Review the resulting diff before committing.

```sh
bun install --frozen-lockfile
bun install --cwd apps/web --frozen-lockfile
bun install --cwd apps/mobile --frozen-lockfile
bun install --cwd services/plaf103-link --frozen-lockfile --ignore-scripts
bun run check
bun run test
bun run test:link
cd apps/web
bunx playwright install chromium
bun run test:e2e
```

E2E tests build and start an isolated production server on port 3001 with a
separate database and media directories. The integration tests create synthetic
accounts and records. Keep `TEST_BASE_URL` unset when running the full suite.

The authenticated TV view is `/app/tv`; `/demo/tv` contains synthetic data.
Use `apps/web/public/brand/niblie-tv.png` for a launcher thumbnail.

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Report
vulnerabilities privately using [SECURITY.md](SECURITY.md).

Project source is MIT licensed. Manufacturer product images and bridge
components retain their own rights; see [asset credits](docs/ASSET_CREDITS.md).

Local experimental identity matching is described in [recognition](docs/recognition.md).
Approved photos and confirmed moments update its reference library; AI suggestions
remain separate from human labels and never trigger feeding.
