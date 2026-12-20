# Animal profiles and reference photos

Open an animal's portrait or name to see its private profile. Owners, admins and editors
can add a date of birth, upload a profile photo and record measured weights in
kilograms with a measurement date. The web chart uses recorded measurements;
the app never invents dates, weights or food intake.

Little moments can be filtered by device or animal, including unidentified clips.
Owners, admins and editors can change a recording's animal label in the library or on the
animal profile. Corrections verify identity only. The database records who last
corrected identity and when. Pet profiles show confirmed clips and clearly
marked suggestions. If a reviewer confirms one pet in a shared clip, remaining
guesses for other pets stay in AI Training until reviewed.

The timeline counts confirmed sightings separately from suggestions. A device
row counts each saved clip once, even if several pets appear. These counts
cannot establish how much food an animal ate. See [recognition](recognition.md)
for the models and their limits.

## Add gallery references

In the web profile choose **Add gallery photos** and select one or more JPEG,
PNG or WebP images. The Android/iOS source includes a native system photo picker
for the same reference library. A native rebuild is required after installing
the image-picker module. Pick clear, varied views of just the named animal;
exclude ambiguous group photos and near-duplicate bursts when possible.

Reference uploads do not replace the profile photo. Each image is labelled with
the selected animal and household. Original upload bytes are retained privately for download. Separate display
previews are oriented, resized within 1600×1600 and re-encoded to WebP. No generative image
edits, cut-outs or effects are applied. Files remain outside Git in private data
storage. Every read/write requires a 2FA session and the correct household;
uploads and removals additionally require owner/admin/editor access.

Uploading alone does not approve a reference. The local recognition worker uses
approved gallery photos and suitable human-confirmed moment labels to update its
example library, without fine-tuning model weights. Uncertain suggestions remain
separate from human-confirmed identity. Grams eaten cannot be derived from
recording duration.

Back up the database together with `data/pet-photos`, `data/pet-references` and
`data/recordings`. Setting `PET_PHOTOS_DIR`, `PET_REFERENCE_DIR` or `RECORDINGS_DIR`
changes the corresponding location. Keep these directories private.

A moment can contain multiple animals. The photo chips link to each profile;
**Who’s visiting?** opens the private clip with portrait choices. Selecting
animals records a human identity correction. It does not retrain a model or
approve an intake estimate. All selected animals must belong to the household.

The thumbnail and identity action open the same centred **A little moment**
dialog. **No animals** is an explicit human observation, separate from
**I’m not sure**, which leaves identity unresolved. The former clears animal
links but retains the clip and its audit information. The library provides a
**No animals** filter. Save failures preserve the selection and show a red alert.

Display preferences under My profile default to United Kingdom dates,
24-hour time and Europe/London. Per-user date order, clock and timezone are
stored separately from notification preferences. Calendar dates such as a
birthday stay on their original day when a timezone changes.

Target weights are stored separately from measured weights, in integer grams.
Editors can change or clear a target on the animal profile; the weight chart
shows the goal as a dashed line. A target never changes a feeding schedule or
triggers dispensing. Targets are household-entered goals, not AI medical advice.

Each feeder has a Currently feeding selector backed by a household food library.
Adding food may include a sample weight in grams and its biscuit count.
Food assignments and sample calibrations retain their history. Biscuit mass
calibration does not establish how much food an animal actually ate.

Private moment sharing uses a normal authenticated route. Share opens the system
share sheet where available; Copy link writes the same URL to the clipboard.
A link grants no access on its own: recipients still need their own account,
two-factor enrollment and membership in the owning household. Login preserves
only explicitly allowed local return paths. Link previews contain no private
animal identity, thumbnail or video. APP_PUBLIC_URL must be reachable by the
recipient; localhost and LAN addresses do not enable remote family access.

Animal profiles have separate Gallery and Moments tabs. Notes are general dated
observations, with an optional source; editors can add, edit and remove them.
Removing a note requires confirmation. Every note mutation is scoped to the
animal and household. The target weight appears as a dashed horizontal line
across the complete chart, including profiles with a single measured weight.

The Pets cards show total gallery photo count, tagged moment count, latest
recorded weight and target weight. Gallery totals include unapproved photos;
tagged moments include saved animal labels, including multi-animal clips, but
exclude unconfirmed AI suggestions and clips marked No animals. Totals cover the
whole household history rather than the latest page of recordings. Latest weight
uses measurement date order and falls back to the original profile weight when
there is no weight history. Missing measurements and targets are labelled clearly.

Use AI Training on the web or Moments → Review guesses in the phone app.
Swipe right to confirm the suggested names or left to dismiss the suggestion.
Skip defers a guess for this session. The web also supports the arrow keys.
Choose **Tell me who’s in it** to save the full set of animals in a clip.
A dismissal can be reconsidered after the reference library changes. A saved
human correction takes precedence over an AI guess. See [recognition](recognition.md).

The Gallery and Moments shortcuts jump to the selected section of a pet profile.
The web gallery loads 24 photos at a time. Open a thumbnail to manage that photo.
On mobile, use Training photos to review new uploads and retry individual failures.
The weight chart appears after the first measurement. Dates use the account’s
time zone, even if the device is set to another region.
