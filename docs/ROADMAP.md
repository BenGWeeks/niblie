# Niblie roadmap

Checked items are implemented. Remaining work includes validation on real devices.
Only synthetic examples belong in this public document.

## Available

- [x] Invitation-only family accounts with two-factor enrollment, cancellation
      and role checks. The first owner is provisioned on the server.
- [x] Phone server selection with an optional build-time address.
- [x] Private animal profiles, editable weight goals and measured weight history.
- [x] Reference-photo galleries and reviewed moment labels.
- [x] Local camera bridge, motion clips and configurable motion sensitivity.
- [x] Moment-type filters, AI presence badges and sampled-frame navigation.
- [x] Per-device food selection with weighed/count calibration samples.
- [x] Public MIT source, clean history, contribution/security policies, secret
      scanning, push protection and private vulnerability reporting.

## In progress

- [x] Private moment links, copy-link action and system share sheet, preserving
      login, two-factor checks and household isolation.
- [x] Food packaging front/label uploads, editable nutrition, local AI extraction
      with review, product-source links and formatted food profiles.
- [x] Ginger N wordmark, compact browser and native launcher icons.
- [ ] Rebuild and validate native branding on devices.

## Recognition and moments

- [ ] Evaluate a dedicated object detector and multi-object tracker.
- [x] Experimental reference-based identity suggestions with uncertain/unknown outcomes.
- [ ] Improve and validate individual recognition across held-out visits and cameras.
- [x] Use approved references and confirmed labels to improve matching, preserving
      human corrections separately from model suggestions.
- [ ] Evaluate on held-out visits, cameras and lighting; report per-animal errors.
- [ ] Whole-visit moments with pre-roll, exit/post-roll handling and explicit
      maximum-duration splits. Capture must continue while analysis is running.
- [ ] Semantic timestamps: entry/exit, eating/watching and people passing.
- [x] Pet and camera lanes on the daily timeline, with direct playback.
- [x] Pet summaries for daily activity, health records and nutrition coverage.
- [ ] Additional camera adapters.

## Feeding and nutrition

- [ ] Verified read-only schedules and device health from supported connectors.
- [x] [PLAF103 manual feeding](local-feeding.md) on web and mobile, including
      portion choice, permissions, calibrated estimates and receipts in simulation.
- [ ] Verify the isolated local connection, preserved onboard schedule and weighed
      output on a physical PLAF103 before enabling the pilot.
- [ ] Record scheduled feed windows, including no visit and unavailable camera.
- [ ] Separate dispensed amounts, estimated intake and confirmed intake.
- [ ] Nutrition insights grounded in reviewed labels, measured weights and the
      available intake evidence. Explicitly show missing data and uncertainty.
- [ ] Notify/approve top-up workflow before opt-in automatic feeding.
- [ ] Automatic top-ups require stable identity/presence checks, a configured daily
      allowance, daily cap, cooldown, healthy camera/device and duplicate-command
      protection. Never retry an uncertain dispense acknowledgement automatically.
- [ ] Shared bowls cannot guarantee exclusive access; support access-controlled
      feeders where possible. A target weight alone is not a feeding prescription.

## Deployment and clients

- [ ] Persistent server deployment with tested backup, restore and recorder handoff.
- [ ] HTTPS deployment guide and private remote-video connectivity.
- [ ] Native platform validation and iOS beta distribution.
- [x] Household feed failure warnings, quiet hours and opt-in phone delivery code.
- [ ] Validate push delivery on devices, extend alert categories and test widgets.

- [ ] Product web research with exact-formula matching, cited sources and editable
      nutrition drafts; keep package observations separate from web-derived values.

- [x] Home Assistant settings connection and camera picker with encrypted token storage.
- [x] Responsive web AI Training review cards with keyboard/touch confirmation and correction.
- [x] Native swipe review, label corrections, private clip playback controls
      and training photo approval with per-file retries.
- [ ] Validate playback and photo uploads on physical Android and iOS devices.
- [x] Home Assistant snapshots and optional animal sighting clips from camera images.
- [ ] Continuous Home Assistant video and audio playback.
