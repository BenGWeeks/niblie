# Nostr release announcements

The **Nostr release note** workflow turns up to four bullets under **What changed** or **What's new** into a short note with a link to the published GitHub release. Put the main change in the first sentence of each bullet. Without suitable bullets the note contains the version and link. No camera data, deployment settings or private changelog are needed.

When GitHub reports a complete, nonempty `Niblie.apk`, the note includes a direct download for that tag. After verifying the first public Zapstore listing, set `ZAPSTORE_ENABLED` to `true` to include the app page on stable Android releases. The store may still show the previous version when a note goes out. The GitHub APK always points to the announced version. TestFlight access remains invitation-only.

## Preview

Run the workflow from main with a published tag and leave **publish** unchecked. Check the Actions job summary. No signing secrets are supplied for previews. A stable release published in a public repository defaults to preview until enabled. Draft releases are skipped. Release candidates marked as prereleases require manual dispatch. For releases created with GitHub's built-in workflow token, use dispatch if no release event runs.

## Connect Amber once

1. Select the intended account in Amber. Create a dedicated NIP-46 connection for Niblie releases with a secure WebSocket relay. Require approval for signing kind 1 events. Keep the account signing key in Amber.
2. In the repository's Actions secrets, store the complete private connection URI as `NOSTR_RELEASE_BUNKER_URI`. Use a separate, persistent Nostr client key for `NOSTR_RELEASE_CLIENT_KEY`. Never supply the account private key or reuse another app's connection. With an authenticated GitHub CLI and nak, the following sends a fresh client key straight to the secret store. Run once in the correct checkout with shell tracing disabled.

   ```sh
   set +x
   set -o pipefail
   nak key generate | gh secret set NOSTR_RELEASE_CLIENT_KEY
   ```

3. Set the Actions variable `NOSTR_RELEASE_PUBKEY` to the intended author's 64-character lowercase hex public key. Optionally set `NOSTR_RELEASE_RELAYS` to a comma-separated list of two to ten distinct secure write relays. Defaults are Primal, Damus and nos.lol.
4. After checking a preview, set the variable `NOSTR_RELEASE_ENABLED` to `true` for automatic signing requests on published stable releases. A manual run with **publish** checked requests signing even when automation is off.

## Approval and recovery

Check the account and text in Amber before approving. The job allows about eleven minutes. It verifies the returned author, signature and event contents and requires acknowledgements from at least two relays before appending a public njump link to the GitHub release. The link marker suppresses subsequent runs.

Before enabling automation, verify the same client can reconnect on a second approved test release. If Amber issues a single-use pairing secret, replace the stored URI after pairing with the reusable connection details provided by the signer. Keep the client key unchanged.

If a publish fails, check for an existing post first. A single relay may already have accepted it. Retrying with unchanged highlights uses the release publication timestamp and the same event ID. Very old events may be refused by relays. If the release changes during signing, verify the post and link manually. Removing a release link cannot retract a public note.

Run `bun test scripts/nostr-release.test.ts` for offline tests with ephemeral keys and simulated relays.
