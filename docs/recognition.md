# Local animal recognition

Recognition is separate from camera capture. A failed or busy model must not
stop recording. The inference server binds to loopback, requires a private
token and receives image bytes without household names. Pictures, features,
model downloads and runtime configuration stay outside version control.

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

## How corrections improve matching

Up to 60 approved gallery photos per animal and the latest 12 human-confirmed,
single-animal moment labels
can supply references. Unconfirmed AI suggestions never supply references.
Frames with multiple detections are excluded. Confirmed clips additionally need
a dominant, consistent appearance across several frames; ambiguous clips are
excluded rather than assigning every passing animal to the clip's label.

New confirmations and changes to gallery approval change the reference manifest.
The next worker cycle refreshes its index and reconsiders unreviewed moments.
Removing an approval or correcting a label removes the old reference from the
active index. Human-reviewed moment labels are never overwritten by the worker.
This updates an example library; it does not fine-tune neural-network weights.

The matcher samples twelve frames per query clip. Candidate detection uses a
lower score threshold than reference creation to handle partial close-up animals;
low-score candidates alone never change a moment to Animal detected. A separate
local presence check confirms uncertain candidates. Every candidate frame is
checked in bounded batches so a brief appearance between the first, middle and
last frames is not discarded. Failed reference retrieval and model requests stay
retryable; an incomplete reference library is not marked as current.

The pending queue excludes already processed reference revisions before applying
its batch limit, so old unreviewed moments remain reachable in large libraries.

Matches normally require two independent reference images/clips and repeated
frames. A single reference requires stronger similarity across at least three
frames. All proposed identities also pass the independent appearance check.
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
