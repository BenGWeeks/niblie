# Offline bowl tracker draft

Full or overlapping piles hide changes in biscuit count. The result describes candidate activity only. It cannot establish how many pieces were eaten or dispensed. Keep clips, masks and review files private.

Use this offline experiment to check which labelled animal covers a bowl during detected activity. A mask outlines an animal, including its body. It cannot prove that its mouth touched food. Check the suggested intervals against the recording before using any times in a reviewed manifest. The tool prints JSON and never changes labels, calibration, profiles or feeding.

Use a separate environment with NumPy, OpenCV, PyTorch, torchvision and Transformers. Tested with Transformers 5.27.1 and the local [SAM 2.1 tiny checkpoint](https://huggingface.co/facebook/sam2.1-hiera-tiny/tree/de431c4043854a71d8101e17995dfe596bf101a5). Supply the model directory containing its safetensors and processor configurations. For a short clip run the following from this directory.

```sh
python video.py recording.mp4 review.json /path/to/model --device cuda
```

The default device is CPU. Use a private JSON file shaped like this example. Copy the exact stillLabels from the same recording and its duration. The preview uses corner coordinates on the recognition image at 960 pixels wide. Bowl rectangles use x, y, width and height on the source video. Clear reference photos must match that resolution and camera position.

```json
{
  "durationSeconds": 30,
  "references": ["clear.jpg"],
  "stillLabels": [
    {
      "petId": "animal-id",
      "preview": { "phase": "middle", "frame": 6, "box": [32, 10, 450, 530] }
    }
  ],
  "bowls": [
    {
      "crop": [40, 190, 160, 72],
      "rimPatches": [
        [40, 150, 40, 32],
        [80, 150, 40, 32]
      ]
    }
  ]
}
```

The tracker follows each reviewed box in both directions at two samples per second. A candidate must obscure two rim patches and cover part of the bowl interior during motion. Overlapping identities are withheld conservatively across the clip. A separately reviewed head can resolve a single sample through an optional reviewedHeads array with entries such as `{"sample":12,"bowl":0,"petId":"animal-id","reviewed":true}`. Indices start at zero. One animal cannot receive credit at two bowls simultaneously. Null means unresolved. Times are in seconds from the clip start and the end is exclusive.

The overlap thresholds are experimental. Fast movement, cuts, incomplete labels, infrared glare, occlusion or a tracking switch can lead to errors. Compare with the footage. Do not assign the whole clip to a pet or turn these intervals directly into grams.

For a sequence from one fixed camera, pass pairs of start timestamps in seconds and the corresponding video review results to `separate_visits`. It groups consecutive activity by animal and bowl, splitting on a change of animal, unresolved contact or a gap over two minutes. Only active intervals add to duration. It rejects overlapping observations at a bowl to prevent double counting. A change of bowls may produce two entries for one outing. Review those together before reporting meal counts.
