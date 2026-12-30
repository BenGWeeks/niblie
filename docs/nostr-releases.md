# Nostr release announcements

The **Nostr release note** workflow turns up to four bullets under **What changed** or **What's new** into a short note with a link to the published GitHub release. Put the main change in the first sentence of each bullet. Without suitable bullets the note contains the version and link. No camera data, deployment settings or private changelog are needed.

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

## Zapstore for Android

The Zapstore job runs after the release note job succeeds on a published stable release. Manual Nostr announcements and GitHub prereleases skip it. The listing uses the latest stable GitHub release tagged `vMAJOR.MINOR.PATCH`, its signed `Niblie.apk` and the SHA-256 checksum. The screenshots use the fictional demo household.

For the first stable release, leave the job disabled. The [zsp 2.0.1 wizard](https://github.com/zapstore/zsp/tree/v2.0.1) publishes the ownership proof together with the first listing.

1. Publish the signed stable APK and checksum on GitHub. On the signing machine, run `zsp check` from the repository root. Verify the selected version, package and signing certificate.
2. Run `zsp` interactively as the owner. Use the Android signing keystore locally and approve the intended Nostr account in Amber. Keep the keystore and its password off GitHub.
3. After publishing, run `zsp check` again and verify the listing, ownership proof and version code. Only then set the repository variable `ZAPSTORE_ENABLED` to `true` for subsequent stable releases.

Review the app, release and any asset or relay requests in Amber using the existing Niblie Releases connection. If approval expires, rerun the failed Zapstore job while that version is still the latest stable release. Check the listing for `org.niblie.app` and its version code before sharing a Zapstore link. The earlier GitHub release note should only link to GitHub.
