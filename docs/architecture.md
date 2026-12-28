# Architecture

The public Next.js service authenticates people, enforces the server’s TOTP enrollment policy and
household membership, and owns the versioned `/api/v1` contract. Each request
checks membership server-side before returning any household data.
React Native clients use the same API with cookies stored by Better Auth's
Expo integration in platform secure storage. Recovery codes are handled by
the same authentication library. The mobile app reloads household membership
on return to the foreground. A change of account or household clears the prior
view and cancels its outstanding requests.

On a new installation the local `setup:owner` command creates the first owner
and household in one transaction. Browser and mobile requests cannot claim
ownership of an empty installation. New accounts require a pending, unexpired
invitation and the matching email address. Better Auth checks both at sign-up
and before inserting the user. A separate authenticated join request checks
the server’s enrollment policy and the invitation before granting membership. Clients use
Niblie’s family routes for membership changes.

SQLite through Drizzle and libSQL stores accounts, households, memberships,
animals, registered devices and recording metadata. MP4s live in a separate
private filesystem directory and are served only after household authorization,
with byte-range support. Public assets and `/demo` must contain no personal data.

The local camera bridge supplies snapshots and WebRTC negotiation. It is not
publicly exposed. A separate capture/analysis worker can ingest recording
metadata using a server-configured machine token. Device IDs determine the
target household; worker clients cannot choose arbitrary households.

[Manual PLAF103 feeding](local-feeding.md) uses a separate, server-bound
Home Assistant action. Web and native clients request a signed review from
`/api/v1/devices/{id}/dispense`. Confirmation reserves the request in SQLite
before contacting Home Assistant. Only the server knows the physical target.
A separate output event determines the receipt, and unresolved results block
further commands until a physical check is recorded. Camera workers and AI
have no path to this action.

The TV view is `/app/tv` and uses the same session and household checks as the
web application. Sofa Launcher can open this URL as a web application using
the supplied thumbnail. The first available camera gets focus on entry. Arrow
keys move focus between cameras and shortcuts. Enter activates the focused
control. Escape closes playback or an open notice, then exits to Devices. Passwordless TV pairing is
future work; do not bypass authentication to make launcher access easier.

AI analysis is a worker interface, not a claim that identification or intake
measurement is implemented. Store unidentified visits explicitly, retain
confidence and source, and distinguish a reviewed correction from a model
estimate. Visit duration alone must never be converted into grams consumed.

## Deployment

Place the family website behind HTTPS on your own domain. Set an
unpredictable persistent auth secret and the correct public base URL. Keep the
bridge, recordings directory and database private; back up all three along with
the auth secret. No DNS changes or public deployment have been made by the
initial implementation. Self-hosting is independent of PETLIBRO subscriptions.
