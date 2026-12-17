# Contributing to Niblie

Bug reports, features, documentation and fixes are welcome. For vulnerabilities,
use [private reporting](SECURITY.md), never a public issue.

## Write everything as if it were public

This repository, its Git history, issues, pull requests, CI logs and attachments
are public. Never commit credentials, camera UIDs, stream addresses, tokens,
password-manager exports, authenticator secrets or browser sessions. Keep runtime
configuration, databases, recordings, packaging uploads and animal photos private.

Use synthetic names and `example.com`, documentation IPs such as `192.0.2.10`,
and generic hostnames. Do not publish real animal or family names, household
addresses, emails, private domains, device identities or medical records.
Screenshots must use `/demo` and be visually inspected before committing. Remove
photo metadata. Deleting sensitive data in a later commit does not remove it
from history; report exposure privately and revoke any exposed credentials.

## Development

Use Node.js 24 and Bun 1.4+. Follow the [README](README.md) for setup. Install
with the committed lockfiles. Keep production secrets out of `EXPO_PUBLIC_*`.

Before submitting:

```sh
bun run check
cd apps/web
bun run test:e2e
```

The tests build an isolated production app, create synthetic households, and
check authentication, two-factor enrollment, access isolation and media handling.
Never point them at a real household. Test native changes on the affected
platform; JavaScript export alone does not verify a physical iOS or Android app.

## Changes and reviews

Open a focused pull request against `main`. Explain the problem, changed behavior,
validation and limitations. Include demo-only screenshots for UI changes.
Preserve keyboard navigation and visible focus, including the TV view. Validate
inputs and use argument arrays when starting subprocesses, never shell strings.

Every animal, food, device, photo and recording belongs to a household. Require
real authentication, verified two-factor enrollment and the correct permissions
on each endpoint. Keep model suggestions distinct from human observations.
Do not infer grams eaten from visit duration. Never add automatic food dispensing
or schedule changes without explicit controls, limits and duplicate protection.

Do not redistribute third-party assets without appropriate rights and credits.
Contributions to the source are licensed under the [MIT licence](LICENSE).
