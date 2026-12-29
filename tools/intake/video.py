"""Experimental offline video review. Never writes to a gateway or operates a feeder."""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from bowl_contact import Bowl, active_samples


def prompts(labels, duration, shape):
    """Convert the reviewed 960-wide preview boxes to actual video coordinates."""
    n, h, w = shape[:3]
    seeds = []
    for label in labels:
        p = label["preview"]
        if p["phase"] not in ("middle", "start") or not 0 <= p["frame"] < 12:
            raise ValueError("Invalid recognition sample")
        second = (p["frame"] + (0.5 if p["phase"] == "middle" else 0)) * max(
            0.5, duration / 12
        )
        index = int(second * 2)
        left, top, right, bottom = np.clip(
            np.asarray(p["box"]) * w / 960, 0, [w, h, w, h]
        )
        if not label["petId"] or not (0 <= index < n and right > left and bottom > top):
            raise ValueError("Missing subject or out-of-frame preview")
        seeds.append((index, [float(left), float(top), float(right), float(bottom)]))
    return seeds


def segment(frames, seeds, model_dir, device):
    import torch
    from transformers import Sam2VideoModel, Sam2VideoProcessor

    processor = Sam2VideoProcessor.from_pretrained(model_dir, local_files_only=True)
    model = (
        Sam2VideoModel.from_pretrained(model_dir, local_files_only=True)
        .to(device)
        .eval()
    )
    n, h, w = frames.shape[:3]
    masks = np.zeros((len(seeds), n, h, w), dtype=bool)
    with (
        torch.inference_mode(),
        torch.autocast(
            device,
            dtype=torch.bfloat16,
            enabled=device == "cuda" and torch.cuda.is_bf16_supported(),
        ),
    ):
        for k, (t, box) in enumerate(seeds):
            session = processor.init_video_session(
                video=list(frames), inference_device=device, video_storage_device="cpu"
            )
            processor.add_inputs_to_inference_session(
                session, frame_idx=t, obj_ids=1, input_boxes=[[box]]
            )
            model(inference_session=session, frame_idx=t)
            for reverse in (False, True):
                for r in model.propagate_in_video_iterator(
                    session, start_frame_idx=t, reverse=reverse, show_progress_bar=False
                ):
                    mask = processor.post_process_masks(
                        [r.pred_masks], original_sizes=[[h, w]], binarize=True
                    )[0]
                    masks[k, r.frame_idx] = mask[0, 0].cpu().numpy()
            del session
    return masks


def fraction(mask, rect):
    x, y, w, h = rect
    if (
        min(x, y) < 0
        or min(w, h) < 2
        or y + h > mask.shape[-2]
        or x + w > mask.shape[-1]
    ):
        raise ValueError("Invalid bowl boundary")
    return mask[..., y : y + h, x : x + w].mean(axis=(-2, -1))


def windows(pets, masks, bowls, activity, heads=()):
    """Report half-open intervals. A null animal preserves unresolved activity."""
    if masks.dtype != bool or masks.ndim != 4 or masks.shape[0] != len(pets):
        raise ValueError("Expected one boolean mask sequence per subject")
    n = masks.shape[1]
    if np.shape(activity) != (len(bowls), n):
        raise ValueError("Activity and mask lengths must agree")
    blocked = set()
    for k, pet in enumerate(pets):
        for j in range(k):
            if pet == pets[j]:
                continue
            sizes = np.minimum(masks[k].sum((1, 2)), masks[j].sum((1, 2)))
            if np.any((masks[k] & masks[j]).sum((1, 2)) > 0.35 * sizes):
                # Independent prompts can attach two identities to the same animal.
                blocked.update((pet, pets[j]))
    hits = []
    for bowl in bowls:
        patches = bowl["rimPatches"]
        if len(patches) < 2:
            raise ValueError("Specify at least two rim patches")
        rim = sum((fraction(masks, r) > 0.2).astype(int) for r in patches)
        hits.append((fraction(masks, bowl["crop"]) > 0.10) & (rim >= 2))
    direct = {}
    for head in heads:
        # Only an independently confirmed head at this specific bowl and instant
        # can resolve overlapping tracks. Do not propagate an override.
        i, b, pet = head["sample"], head["bowl"], head["petId"]
        if not (
            0 <= i < n
            and 0 <= b < len(bowls)
            and pet in pets
            and head.get("reviewed") is True
        ):
            raise ValueError("Invalid reviewed head")
        direct.setdefault((b, i), set()).add(pet)
    result = [[] for _ in bowls]
    for i in range(n):
        choices = []
        for b in range(len(bowls)):
            group = {pets[k] for k in np.flatnonzero(hits[b][:, i])}
            group = direct.get((b, i), group)
            pet = next(iter(group)) if len(group) == 1 else None
            if pet in blocked and (b, i) not in direct:
                pet = None
            choices.append(pet if activity[b][i] else None)
        for b, runs in enumerate(result):
            if not activity[b][i]:
                continue
            pet = choices[b] if choices.count(choices[b]) == 1 else None
            if runs and runs[-1]["pet"] == pet and runs[-1]["end"] == i / 2:
                runs[-1]["end"] += 0.5
            else:
                runs.append({"pet": pet, "start": i / 2, "end": (i + 1) / 2})
    return result


def report(frames, refs, config, masks):
    gray = [cv2.cvtColor(im, cv2.COLOR_RGB2GRAY) for im in frames]
    bowls = config["bowls"]
    active = [
        active_samples(Bowl(b["rimPatches"], b["crop"], refs).observations(gray), 2)
        for b in bowls
    ]
    return windows(
        [item["petId"] for item in config["stillLabels"]],
        masks,
        bowls,
        active,
        config.get("reviewedHeads", []),
    )


def read_video(path):
    cap = cv2.VideoCapture(str(path))
    try:
        fps = cap.get(cv2.CAP_PROP_FPS)
        if not cap.isOpened() or fps < 2:
            raise ValueError("Need a local clip at 2 fps or more")
        images = []
        i = 0
        while cap.grab():
            if i == round(len(images) * fps / 2):
                ok, frame = cap.retrieve()
                if not ok:
                    raise ValueError("Unreadable video")
                images.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            i += 1
        return np.stack(images)
    finally:
        cap.release()


def separate_visits(clips, gap=120):
    """Join timed activity for one camera, preserving changes of animal at each bowl.

    Input pairs a clip start in seconds with its per-bowl windows. Never promote
    unknown activity to a named animal, even between sightings of the same pet.
    Overlapping recordings are rejected to avoid billing the same time twice.
    """
    if gap < 0 or not np.isfinite(gap):
        raise ValueError("Invalid gap")
    spans = []
    for start, by_bowl in clips:
        for bowl, runs in enumerate(by_bowl):
            for run in runs:
                a, b = run["start"], run["end"]
                if not np.isfinite([start, a, b]).all() or not 0 <= a < b:
                    raise ValueError("Invalid contact interval")
                spans.append((start + a, start + b, bowl, run["pet"]))
    groups = []
    latest = {}
    for a, b, bowl, pet in sorted(spans, key=lambda item: item[0]):
        previous = latest.get(bowl)
        if previous and a < previous["end"]:
            raise ValueError("Overlapping observations for one bowl")
        if previous and pet and previous["pet"] == pet and a - previous["end"] <= gap:
            previous["end"] = b
            previous["activeSeconds"] += b - a
        else:
            latest[bowl] = {
                "pet": pet,
                "bowl": bowl,
                "start": a,
                "end": b,
                "activeSeconds": b - a,
            }
            groups.append(latest[bowl])
    return groups


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("clip", "manifest", "model"):
        parser.add_argument(arg, type=Path)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    args = parser.parse_args()
    config = json.loads(args.manifest.read_text())
    frames = read_video(args.clip)
    refs = [
        cv2.imread(str(args.manifest.parent / r), cv2.IMREAD_GRAYSCALE)
        for r in config["references"]
    ]
    if not refs or any(r is None or r.shape != frames.shape[1:3] for r in refs):
        parser.error("Provide clear references at the same camera resolution")
    seeds = prompts(config["stillLabels"], config["durationSeconds"], frames.shape)
    masks = segment(frames, seeds, args.model, args.device)
    print(json.dumps(report(frames, refs, config, masks), indent=2))
