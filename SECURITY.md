# Security policy

Niblie handles private animal and household data, camera streams and device
connections. Report security issues privately and test only systems you own or
have permission to assess.

## Reporting

**Do not open a public issue or pull request for a vulnerability.** Use
[GitHub private vulnerability reporting](https://github.com/BenGWeeks/niblie/security/advisories/new).
Include the affected commit, reproduction steps using synthetic data, the impact,
and a minimal proof of concept if available. Never include real tokens, camera
UIDs, passwords, session cookies, private domains, family data or animal records.

If you exposed a credential, revoke or rotate it promptly, then report the
exposure privately. Removing a file in a later commit does not erase Git history.

We aim to acknowledge reports within a few working days, investigate and keep
reporters informed. Please allow time for coordinated fixes before disclosure.
Credit is optional. This volunteer project does not offer a paid bug bounty.

## Supported versions

Security fixes target `main`. Until a stable release is published, update to the
latest commit before reporting. Older development snapshots are unsupported.

## Scope

- Authentication, two-factor enforcement and household isolation.
- Role checks for animal, food, device, media and settings operations.
- Upload handling, private storage, media paths and byte-range responses.
- Camera bridge signaling, worker authentication and secret handling.
- Model inputs, untrusted packaging text and separation of AI suggestions from
  reviewed observations and physical device commands.
- Web, native, TV, deployment configuration and this repository's dependencies.

Report upstream device, operating-system, go2rtc or model vulnerabilities to their
maintainers unless Niblie introduces a separate exploitable issue. Scanner output
should include a reproducible impact. Avoid disrupting feeding, water, cameras,
other users' data or devices while researching.

## Deployment expectations

Keep databases, media, credentials and local configurations outside Git and
public asset directories. Use HTTPS for remote access. Keep bridge and model
ports private. Niblie requires authentication and two-factor enrollment; do not
bypass them for TV or family access. Secret scanning and push protection are
additional safeguards, not a substitute for reviewing files and their history.
