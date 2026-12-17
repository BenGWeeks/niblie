# Niblie roadmap

This list describes status, not a promise that a model or integration is ready.
Only synthetic examples belong in this public document.

## Available

- [x] Authenticated households with two-factor enrollment and role checks.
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
- [x] Ginger-cat web branding and native icon source updated.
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
- [ ] Additional camera adapters and a per-animal, multi-camera daily timeline.

## Feeding and nutrition

- [ ] Verified read-only schedules and device health from supported connectors.
- [ ] Manual Feed now with portion choice, permissions, calibration and receipts.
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
- [ ] Configurable notifications, home-screen widgets and native feature parity.
