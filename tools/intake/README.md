# Experimental offline bowl analysis

Install numpy and opencv-python-headless in a virtual environment. Run `python -m unittest` here. The analysis functions run offline. The optional batch command below reads local gateway storage and never operates a feeder.

1. For each fixed bowl, initialise `Bowl` with rim patches, an interior rectangle (x, y, width, height in pixels) and clear grayscale reference images under representative lighting. Use at least two textured rim patches.
2. Call `observations` on each bowl with the same ordered grayscale frames sampled at 2 Hz. Pass the resulting clip × bowl lists to `visits` alongside clip start datetimes and fps. Activity seconds are a review aid. Overlapping clips may double count time.
3. Review identities and select unobstructed, stable before and after BGR crops. Use `surface_change` with a boolean interior mask and three or more candidate kibble radii in pixels for brown food. It compares local contrast maxima with and without a warm-colour mask. It returns a spread across detectors only if losses exceed within-window fluctuations. Edges and shadows can produce extra peaks. Validate against hand counts and weighed portions before interpreting peaks as pieces.
4. Only for independently measured counts, call `allocation` per bowl with additions and a measured piece weight. For simultaneous participants supply independently calibrated rates, active seconds and identities, including unidentified participants. Missing rates leave the change unassigned. Missing additions or no measurable loss return None. Discard ambiguous intervals, spills and unobserved interventions. Never convert visit duration alone to grams or use these results to control dispensing.

## Reviewed visits

The profile chart is experimental. Use a test copy of the migrated gateway database and recordings. Keep the private manifest outside the repository. One entry per recording describes a reviewed interval in seconds, with clear frames at the start and end. Use different crops for different bowls. Do not repeat an interval from another overlapping recording.

```json
[
  {
    "household": "household-id",
    "camera": "camera-id",
    "feeder": "feeder-id",
    "clip": "recording-id",
    "window": [0, 25],
    "bowls": [
      {
        "crop": [80, 120, 160, 160],
        "clearSingleLayer": true,
        "radius": 5,
        "beforePieces": 12,
        "addedPieces": 5,
        "afterPieces": 9,
        "participants": [
          {
            "pet": "pet-id",
            "eatingConfirmed": true,
            "activeSeconds": 20,
            "starter": [0.1, 0.4]
          }
        ]
      }
    ]
  }
]
```

```sh
python process.py DATABASE RECORDINGS MANIFEST
python process.py DATABASE RECORDINGS MANIFEST --save
```

The first command previews results without writing. The second replaces only the experimental estimate field for each eligible recording. Use a backup. Run entries in chronological order. Results disappear from the chart after a label change or clip deletion. The chart groups neighbouring clip starts within two minutes on the same local day. Each stack represents the sum of available estimates for that visit. Light bands indicate sensitivity to input assumptions.

- Enter observed additions per bowl. Zero means confirmed no additions. Unknown additions prevent an estimate. Scheduled and manual output records flag possible dispensing, but the gateway only retains the latest scheduled output. Check actual output and the split across bowls. A scheduled quantity cannot establish either.
- For a single layer, count the visible pieces before and after or omit both counts to use multi-scale image detection. Keep the camera fixed and check that the entire bowl is in frame. A positive count difference plus additions is only usable after ruling out spillage, unseen animals and other food removal. Mark verifiedCounts only after validating the detector against actual counts.
- For piles, set clearSingleLayer to false and foodVisible to true only after verifying food and actual eating. Supply an initial range of pieces per second for each participant. All numbers above are illustrative. Use active eating seconds, excluding sniffing and waiting. Do not infer duration from the length of a recording.
- For a single confirmed eater, you can omit activeSeconds and provide rimPatches on the bowl. Provide two or more textured rim rectangles in the same pixel coordinates as crop. The processor uses the clear beginning and end frames as references and samples at 2 Hz. Check the result for missed movement and partial occlusion. For multiple animals enter individual active times.
- For multiple animals in a bowl, list every participant, including a null pet for unknown individuals. Measured loss is split in proportion to active time times the midpoint of each rate range. Unidentified shares remain unassigned. This split does not quantify the full uncertainty in attribution.
- A human-confirmed, single-animal count change can calibrate the rate even when food remains. After three prior samples per pet, camera and food calibration, the rolling median of up to nine rates replaces the starting midpoint. The spread uses two median absolute deviations with a 15% minimum. These are engineering heuristics. Rate predictions and shared visits never train the rate. The starter range is required for fallback and is flagged on the chart.
- The processor requires reviewed identities, verified food calibration for that interval and local MP4 recordings. It does not automatically find eating intervals or run in the background. No worker should be pointed at household data until validated on a copy.

## Daily guide

On the web profile, editors can choose a manual daily target or an adult maintenance estimate for healthy cats or dogs at ideal weight eating a single verified food. Mobile displays the same guide. Automatic mode needs a recorded weight and reviewed calorie density. For mixed diets, growth, pregnancy, lactation or a weight-management plan use an individual veterinary recommendation. Activity is selected manually. Camera counts cannot establish daily exercise.

The optional calculation uses the [FEDIAF 2025 nutritional guidelines](https://europeanpetfood.org/wp-content/uploads/2025/09/FEDIAF-Nutritional-Guidelines_2025-ONLINE.pdf#page=55), pages 55–57. It uses kilograms raised to 0.67 for cats or 0.75 for dogs and converts energy to grams using kcal per 100 g. The dotted line represents the current guide across the whole window. A partial day below the line is insufficient evidence of underfeeding. No estimates or guides affect feeding controls.
