# Architecture

The public Next.js service authenticates people, enforces TOTP enrollment and
household membership, and owns the versioned `/api/v1` contract. Each request
checks membership server-side; hiding UI controls is not authorization.
React Native clients use the same API with cookies stored by Better Auth's
Expo integration in platform secure storage. Recovery codes are handled by
the authentication library, not a custom OTP implementation.

SQLite through Drizzle and libSQL stores accounts, households, memberships,
animals, registered devices and recording metadata. MP4s live in a separate
private filesystem directory and are served only after household authorization,
with byte-range support. Public assets and `/demo` must contain no personal data.

The local camera bridge supplies snapshots and WebRTC negotiation. It is not
publicly exposed. A separate capture/analysis worker can ingest recording
metadata using a server-configured machine token. Device IDs determine the
target household; worker clients cannot choose arbitrary households.

The TV view is `/app/tv` and uses the same session and household checks as the
web application. Sofa Launcher can open this URL as a web application using
the supplied thumbnail. Arrow keys move focus spatially; Enter activates a
focused control and Escape closes camera playback. Passwordless TV pairing is
future work; do not bypass authentication to make launcher access easier.

AI analysis is a worker interface, not a claim that identification or intake
measurement is implemented. Store unidentified visits explicitly, retain
confidence and source, and distinguish a reviewed correction from a model
estimate. Visit duration alone must never be converted into grams consumed.

## Deployment

For `pets.example.com`, place the web application behind HTTPS. Set an
unpredictable persistent auth secret and the correct public base URL. Keep the
bridge, recordings directory and database private; back up all three along with
the auth secret. No DNS changes or public deployment have been made by the
initial implementation. Self-hosting is independent of PETLIBRO subscriptions.
