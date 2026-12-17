# Project conventions

Use Bun for JavaScript dependencies and scripts. The web client uses Next.js,
React and TypeScript; Android and iOS use React Native through Expo.

Protect every animal, device and media endpoint with a real session, verified
two-factor enrollment, and household membership. Never return device UIDs,
MQTT credentials, stream source addresses or bridge tokens to a browser. The
user-authorized device details page may show a validated LAN IP to the owning
household’s owner/admin only; never include UIDs or authentication secrets. Keep local
configuration, device photos, recordings, databases and secrets out of Git.

Treat feeding and water availability as critical device functions. Read-only
camera tests come first. Do not modify firmware, redirect MQTT, dispense food,
change schedules or reboot devices without explicit authorization for that action.

The /demo routes contain clearly labelled synthetic data. Do not silently
substitute demo data when a real connection fails. Never infer grams eaten from
visit duration alone. Keep model estimates separate from reviewed observations.

Check the web app's AGENTS.md for installed Next.js guidance. Run the relevant
type checks, lint, authentication isolation tests, and production build before
publishing changes. TV interfaces must work with arrow keys, Enter and Escape,
have visible focus, and preserve authentication and household isolation.
