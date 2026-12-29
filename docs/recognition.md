# Local animal recognition

Recognition is separate from camera capture. A failed or busy model must not
stop recording. The inference server binds to loopback, requires a private
token and receives image bytes without household names. Pictures, features,
model downloads and runtime configuration stay outside version control.

Household editors can add up to 500 characters of **Identifying features**
under **Edit pet** on the web or on the mobile animal profile. Describe visible
markings, ear shape, tail patterns and distinctive accessories. Use the animal’s
own left and right. A collar can be hidden or removed. Leave out names and contact details. Keep unrelated information in the separate description field.

The local appearance verifier receives these clues alongside species, breed and
reference photos when checking an identity proposed by the matcher. General
notes stay out of the prompt. Editing these clues leaves the trained image
weights, reference photos and confirmed labels unchanged.

The current pipeline uses:

1. [RT-DETRv2 R18](https://huggingface.co/PekingU/rtdetr_v2_r18vd) to locate animals.
2. [pet-recognition-small](https://huggingface.co/open-noodle/pet-recognition-small)
   to compare cropped animal appearances. Its Apache-2.0 model uses a frozen
   DINOv2 backbone and a trained identity projection. The model revision is
   pinned in the inference server.
3. The configured local vision model to independently reject proposed identities
   with conflicting appearance, coat colour or markings. It cannot introduce
   an identity that the visual matcher did not propose.

COCO detections can confuse closely cropped cats with dogs. Cat/dog labels are
therefore a shared candidate family; individual identity still requires visual
similarity and an appearance check. This is an experimental matcher, not a
validated feeding controller. Similarity values are not probabilities.

## Reviewing together

Each session shuffles its current page, leaving the chronological cursor intact. The web and mobile clients ask for a 90-second reservation when a card opens and renew it every 30 seconds. This updates the all-dates count while the first page is active. A filtered page or a session with skipped items keeps a local count. A card held by another member is bypassed for this session. If a client goes offline or closes, its lease expires. Reservations are advisory. The first valid save wins and the existing stale-answer checks still protect human decisions. Apply the database migrations before upgrading the gateway.

## One question per likely visit

The gateway filters Training before counting or paging. Within each camera a visit spans at most two minutes from the newest clip. Only a single suggested animal with overlapping boxes can share a question. A different guess, a detection of multiple animals or an uncertain clip breaks the group. The representative has the highest detector score, a proxy for clarity. A confirmed single still for the same animal takes priority. Other clips keep their own labels and remain in Moments. No additional controls are required.

The all-dates queue checks the most recent 20,000 recordings for the selected household or camera. Older recordings remain separate. The day view groups within the selected local day. Existing clients get the shorter suggestions list from the gateway. Updated clients also honour the day view flag.

## Goat recognition

The detector can find an animal while getting its species wrong. Its model has
no goat category. When the profile species is Goat, Niblie asks the local vision
model to classify the animal inside the proposed box. Only a single clear goat
can become a reference. Changing the vision model causes these references to be
checked again. Existing cat and dog references keep their cache.

For camera footage, the matcher compares plausible four-legged animals against
these examples. Repeated observations, a clear visual match and separation from
other pets are still required. The local model checks the species in the exact
review crop and compares the markings with the approved photos before suggesting
an identity. A species match alone cannot name an animal. A missed detection,
a dark or distant subject, or several animals overlapping can leave a visit
unidentified. After an upgrade, pending goat suggestions are checked again
even if they already have a review image. Human confirmations and dismissals
stay in place.

If the local model cannot screen the references, processing pauses for that
device and retries. This can also delay other species on that device. Niblie
keeps completed reference checks and waits for a complete library before
suggesting identities.

## Photo review

A suggestion can refer to a particular frame and bounding box. Niblie shows
a close-up and can outline the same animal in the original frame. Each answer
is checked against the current suggestion before saving. A correction to one
animal leaves the other animals in the frame available for separate review.
A rejected match can return later with a different candidate for that same
region. Another pet elsewhere in the video is a separate question.

On a phone, tap the suggested name to inspect the match score. It measures
visual similarity. There is no calibrated percentage chance of a correct
identification. Use the full image or the clip when the crop is unclear, or
skip it without teaching the matcher a name.

## How corrections improve matching

For each animal the gateway considers up to 60 approved gallery photos and
60 human-confirmed recordings. It rotates among cameras and six four-hour UTC
time bands per camera. These bands help vary the lighting but cannot tell
whether a camera used night vision. Recordings from the same camera must
start at least ten minutes apart to reduce repetitive examples.

Within each band the gateway prefers reviewed crops, then more recent footage.
A crop must be labelled for the animal in question. At most 12 of the 60
recordings can be whole clips without a labelled crop. These need a single
confirmed identity and consistent appearance across multiple frames.
The worker filters ambiguous examples, so fewer may be used. Automatic
suggestions never supply references.

When the selected examples change, the next worker cycle refreshes its index
and reconsiders unreviewed moments. Other confirmations stay on their recordings.
Removing an approval or correcting a label removes the old reference from the
active index. Human-reviewed moment labels are never overwritten by the worker.
This updates an example library; it does not fine-tune neural-network weights.

The matcher starts with twelve frames. On clips of at least six seconds with a
tentative identity and no qualifying match, it checks twelve interleaved views.
If still uncertain, it can check twelve additional views across the visit,
including four near each end. A detail vote must be separated from other votes
for that animal by at least one twelfth of the clip. Each pass must independently
meet the matching thresholds for a candidate from the first pass. Conflicting
candidate sets stop escalation. A short or unavailable detail sequence leaves
the identity unresolved. The interface replays the sampled view used for the
suggestion. Targeted retries on detail stills enforce the same spacing. Skip recovery uses its own sampling rules.

Candidate detection uses a
lower score threshold than reference creation to handle partial close-up animals;
low-score candidates alone never change a moment to Animal detected. A separate
local presence check confirms uncertain candidates. Every candidate frame is
checked in bounded batches so a brief appearance between the first, middle and
last frames is not discarded. Failed reference retrieval and model requests stay
retryable. The worker saves completed reference work and waits for a complete
index. If one query fails, the worker retries that clip later while processing
other clips. Logs use a short hash and a stage name to identify recurring failures.
The `appearance-truncated` stage means the local model ran out of room for
its reply. The worker asks for a short explanation, rejects incomplete answers
and retries without changing any labels. It never writes the images or model
reply to the log.

The worker tracks changes to the examples separately from changes to the
recognition code. New clips come first. An updated matcher may retry previously
uncertain clips with animal evidence. A **Nope** or a partial dismissal stays
in effect until the reference library changes. The server checks this again
when saving to protect decisions made while the worker was busy.

Matches normally require two independent reference images/clips and repeated
frames. A single reference requires stronger similarity across at least three
frames. A weaker frame cannot cancel a qualifying pair. The independent
appearance check compares crops from the strongest supporting frames with
the best matching approved examples. Older single-animal references without
crop coordinates use their original frames.
They appear as AI suggestions with a Confirm action, separately from human labels.
Unknown outcomes are expected for distant, obscured or unfamiliar animals.

## Run locally

Create a Python virtual environment outside tracked source, install CPU or CUDA
PyTorch as appropriate, then install `services/recognition/requirements.txt`.
Set `RECOGNITION_TOKEN` to a new random secret of at least 32 characters. Start:

```sh
python -m uvicorn services.recognition.server:app --host 127.0.0.1 --port 11436 --no-access-log
```

The background Bun worker needs the existing bridge configuration/credentials,
`RECOGNITION_URL=http://127.0.0.1:11436`, the matching `RECOGNITION_TOKEN` and the
configured loopback `LOCAL_VISION_URL` / `LOCAL_VISION_MODEL`. Run:

```sh
bun services/recognition/worker.ts
```

`--once` processes one batch; `--recording=UUID` limits it to a particular unreviewed moment. Cache files default to the ignored `.bridge` tree.
Use a separate process supervisor so capture remains independent. An optional
private `RECOGNITION_EXCLUDED_MOMENTS` comma-separated list can quarantine
questionable moment references without changing their human labels.

## Evaluation and limits

Evaluate against held-out visits, including unknown animals, different lighting
and cameras. Adjacent clips from one visit are correlated and must not be reported
as independent evidence of general accuracy. Tests cover ambiguity, reference
revocation, repeated evidence and household isolation. Local early evaluation
still shows low recall; reliable individual recognition is not complete merely
because the inference pipeline runs. Human confirmation remains necessary.

No automatic dispensing, nutritional decisions, eating detection or biscuit
counting is enabled by identity suggestions.

## Group routine camera clips

Open **Devices**, choose a Home Assistant camera and edit its recording settings.
Enable **Save animal sightings** and **Group routine clips**, choose the regular
animals for that camera and select 15, 30 (default) or 60 minutes. Only an owner
or administrator can change this household setting. It starts off for every
camera and applies to new clips. Turning it off also restores normal retention for existing clips.

The grouped view shows one example per camera per clock interval, preferring a
recognised regular over unidentified movement. **Show all clips** expands the
loaded list. The camera still records and runs recognition. Camera alerts are
quiet while identification is pending, for unidentified activity and for
matches limited to the selected animals. Another recognised animal, a tagged
person or vehicle, and scheduled feeds stay separate. A missed identification
can put a visitor in a group. Leave grouping off where every alert matters.

The normal household expiry limit always applies. A new unreviewed clip also
expires after 48 hours if every detected animal matches a selected profile and
passes the appearance check. Uncertain clips retain their normal lifetime.
Editors can open a clip and choose **Keep for normal retention**. Reviewing the
identity also restores normal retention. The training queue remains ungrouped.

## Which suggestions need a person?

New and reprocessed suggestions stay available for correction in Moments. Training sets aside a single match only when one animal was visible, presence and appearance checks passed, detection scored at least 0.90, similarity at least 0.80, margin at least 0.18, and at least four frames each had three supporting examples. These are provisional thresholds, not probabilities. Exclusions and human decisions take priority. A stable sample of roughly one in ten eligible recording IDs stays in Training for spot checks. No automatic suggestion becomes a confirmed label or reference. The backlog can grow as new recordings arrive.

## One-tap Skip

A skip is not a negative label. A pending, unreviewed guess moves out of Training while the local worker samples both normal and interleaved frames. It looks for separate detections, discards overlapping or low-detail candidates and reruns identity and appearance checks against current examples. These checks are heuristics. A single merged detection cannot always be separated. The worker never guesses a split by cutting a box in half.

Skipped crops are remembered. Without a usable alternative, the recording remains in Moments, where it can still be labelled. After three skipped crops the system stops prompting on that recording. Human-labelled subjects and retries fixed to a rejected crop are skipped locally only. Older gateways and connection failures also fall back to a session-only skip. Upgrade the local recognition server and worker together with the gateway before use.
