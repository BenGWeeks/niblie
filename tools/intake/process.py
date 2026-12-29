"""Local batch processor for reviewed bowl visits."""

from copy import deepcopy
import argparse
import json
from pathlib import Path
import re
import sqlite3
import cv2
import numpy as np
from estimate import (
    Bowl,
    contact_seconds,
    allocation,
    surface_change,
    rate_band,
    counted_change,
)


def sample(path, start, end):
    video = cv2.VideoCapture(str(path))
    try:
        fps = video.get(cv2.CAP_PROP_FPS)
        if not video.isOpened() or fps < 3 or end - start < 2 or start < 0:
            return None
        batches = []
        for second in (start, end - 1):
            video.set(cv2.CAP_PROP_POS_FRAMES, round(fps * second))
            frames = []
            for _ in range(3):
                ok, frame = video.read()
                if not ok:
                    return None
                frames.append(frame)
            batches.append(frames)
        return batches
    finally:
        video.release()


def timed_bowls(path, start, end, bowls, frames):
    """Estimate active seconds from movement and rim occlusion for a reviewed sole eater."""
    bowls = deepcopy(bowls)
    if not frames:
        return bowls
    pending = []
    refs = [cv2.cvtColor(im, cv2.COLOR_BGR2GRAY) for batch in frames for im in batch]
    for bowl in bowls:
        participants = bowl["participants"]
        if (
            len(participants) != 1
            or "activeSeconds" in participants[0]
            or not participants[0].get("eatingConfirmed")
        ):
            continue
        patches = bowl.get("rimPatches", [])
        if len(patches) < 2:
            continue
        for x, y, w, h in [*patches, bowl["crop"]]:
            if (
                x < 0
                or y < 0
                or w < 2
                or h < 2
                or x + w > refs[0].shape[1]
                or y + h > refs[0].shape[0]
            ):
                raise ValueError("Invalid reference boundary")
        pending.append((participants[0], Bowl(patches, bowl["crop"], refs), []))
    if not pending:
        return bowls
    previous = None
    video = cv2.VideoCapture(str(path))
    try:
        fps = video.get(cv2.CAP_PROP_FPS)
        if fps < 3:
            return bowls
        first = round(start * fps)
        video.set(cv2.CAP_PROP_POS_FRAMES, first)
        due = 0
        for index in range(round(end * fps) - first):
            if not video.grab():
                return bowls
            if index < round(due * fps / 2):
                continue
            ok, image = video.retrieve()
            if not ok:
                return bowls
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
            for _, detector, observations in pending:
                scores = detector.visible(gray)
                patch = detector.patch(gray, detector.interior)
                motion = (
                    0
                    if previous is None
                    else float(
                        np.mean(
                            cv2.absdiff(
                                patch, detector.patch(previous, detector.interior)
                            )
                            > 18
                        )
                    )
                )
                observations.append((int(sum(scores < 0.48)), motion, 0))
            previous = gray
            due += 1
        for person, detector, observations in pending:
            person["activeSeconds"] = contact_seconds(observations, 2)
    finally:
        video.release()
    return bowls


def evaluate(frames, bowls, labels, scale, dispense, history=None, duration=600):
    if not frames or not bowls or not scale or scale <= 0:
        return []
    height, width = frames[0][0].shape[:2]
    used = np.zeros((height, width), bool)
    results = []
    if dispense and not any(
        type(b.get("addedPieces")) is int and b["addedPieces"] > 0 for b in bowls
    ):
        return []
    for bowl in bowls:
        x, y, w, h = bowl["crop"]
        if (
            min(x, y) < 0
            or min(w, h) < 12
            or x + w > width
            or y + h > height
            or used[y : y + h, x : x + w].any()
        ):
            raise ValueError("Check bowl boundaries")
        used[y : y + h, x : x + w] = True
        added = bowl.get("addedPieces")
        if type(added) is not int or added < 0:
            continue
        people = bowl["participants"]
        if not people or any(
            p["pet"] is not None and p["pet"] not in labels for p in people
        ):
            continue
        if any(
            p.get("eatingConfirmed") is not True
            or not 0 < p.get("activeSeconds", 0) <= duration
            for p in people
        ):
            continue
        if len({p["pet"] for p in people}) != len(people):
            raise ValueError("Duplicate participant")
        change = None
        method = "visible"
        if bowl.get("clearSingleLayer") is True:
            counted = counted_change(
                bowl.get("beforePieces"), added, bowl.get("afterPieces")
            )
            if counted is not None:
                if not counted:
                    continue
                change = (counted, counted)
                method = "counted"
            else:
                radius = bowl["radius"]
                if type(radius) is not int or not 2 <= radius <= min(w, h) // 4:
                    raise ValueError("Check biscuit radius")
                before, after = [
                    [im[y : y + h, x : x + w] for im in batch] for batch in frames
                ]
                mask = cv2.ellipse(
                    np.zeros((h, w), np.uint8),
                    (w // 2, h // 2),
                    (w // 2, h // 2),
                    0,
                    0,
                    360,
                    1,
                    -1,
                ).astype(bool)
                change = surface_change(
                    before, after, mask, [radius - 1, radius, radius + 1], added
                )
                if not change:
                    continue
        if change and len(people) == 1:
            p = people[0]
            if p["pet"] is None:
                continue
            item = dict(
                pet=p["pet"],
                low=change[0] * scale,
                high=change[1] * scale,
                method=method,
            )
            if method == "counted" or (
                change[1] <= change[0] * 1.25 and bowl.get("verifiedCounts") is True
            ):
                item["rate"] = sum(change) / 2 / p["activeSeconds"]
            results.append(item)
            continue
        if not all("starter" in p for p in people):
            continue
        bands = [
            rate_band((history or {}).get(p["pet"], []), p["starter"]) for p in people
        ]
        mode = "starter" if any(r[2] == "starter" for r in bands) else "calibrated"
        if change:
            # Split the observed loss using calibrated relative effort, leaving unknown shares unassigned.
            evidence = [
                (p["pet"], p["activeSeconds"], (r[0] + r[1]) / 2)
                for p, r in zip(people, bands)
            ]
            low, high = [allocation(v, 0, 0, scale, evidence) for v in change]
            for pet in low:
                if pet is not None and low[pet] > 0:
                    results.append(
                        dict(pet=pet, low=low[pet], high=high[pet], method=mode)
                    )
        else:
            # Only use rates when feeding itself was witnessed, with food present.
            if bowl.get("foodVisible") is not True:
                continue
            for p, (lo, hi, source) in zip(people, bands):
                if p["pet"] is not None:
                    results.append(
                        dict(
                            pet=p["pet"],
                            low=scale * lo * p["activeSeconds"],
                            high=scale * hi * p["activeSeconds"],
                            method=source,
                        )
                    )
    return results


def process(db, root, entry, save=False):
    row = db.execute(
        """SELECT * FROM recording WHERE household_id=? AND device_id=? AND id=?
          AND animal_review='animals' AND identity_reviewed_at IS NOT NULL""",
        (entry["household"], entry["camera"], entry["clip"]),
    ).fetchone()
    if not row:
        return []
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.mp4", row["filename"]):
        return []
    path = (root / row["filename"]).resolve()
    if path.parent != root.resolve():
        return []
    start, end = entry["window"]
    if not 0 <= start < end <= row["duration_seconds"]:
        raise ValueError("Invalid window")
    first = row["started_at"] + int(start * 1000)
    last = row["started_at"] + int(end * 1000)
    args = (row["household_id"], entry["feeder"], first, last)
    samples = db.execute(
        """SELECT c.sample_milligrams,c.sample_pieces,c.id FROM device_food d
        JOIN food_calibration c ON c.id=d.calibration_id AND c.household_id=d.household_id AND c.food_id=d.food_id
        WHERE d.household_id=? AND d.device_id=? AND d.starts_at<=? AND (d.ends_at IS NULL OR d.ends_at>?)""",
        args,
    ).fetchall()
    if len(samples) != 1 or min(samples[0][:2]) <= 0:
        return []
    scale = samples[0][0] / 1000 / samples[0][1]
    dispense = db.execute(
        """SELECT 1 FROM scheduled_output WHERE household_id=? AND device_id=? AND reported_at BETWEEN ? AND ?
    UNION ALL SELECT 1 FROM manual_feed WHERE household_id=? AND device_id=? AND requested_at BETWEEN ? AND ?
    UNION ALL SELECT 1 FROM manual_feed WHERE household_id=? AND device_id=? AND reported_at BETWEEN ? AND ?""",
        args * 3,
    ).fetchone()
    labels = json.loads(row["pet_ids"]) or [row["pet_id"]]
    calibration = samples[0][2]
    history = {}
    for previous in db.execute(
        """SELECT bowl_estimates,identity_reviewed_at FROM recording
      WHERE household_id=? AND device_id=? AND started_at<? AND bowl_estimates IS NOT NULL
      AND animal_review='animals' ORDER BY started_at DESC LIMIT 500""",
        (row["household_id"], row["device_id"], row["started_at"]),
    ):
        data = json.loads(previous[0])
        if data.get("calibration") != calibration or data["reviewed"] != previous[1]:
            continue
        for item in data["portions"]:
            if "rate" in item:
                history.setdefault(item["pet"], []).append(item["rate"])
    frames = sample(path, start, end)
    result = evaluate(
        frames,
        timed_bowls(path, start, end, entry["bowls"], frames),
        labels,
        scale,
        dispense,
        history,
        end - start,
    )
    if save:
        payload = (
            json.dumps(
                dict(
                    reviewed=row["identity_reviewed_at"],
                    portions=result,
                    calibration=calibration,
                ),
                allow_nan=False,
            )
            if result
            else None
        )
        with db:
            updated = db.execute(
                """UPDATE recording SET bowl_estimates=? WHERE household_id=? AND id=? AND identity_reviewed_at=? AND bowl_estimates IS ?""",
                (
                    payload,
                    row["household_id"],
                    row["id"],
                    row["identity_reviewed_at"],
                    row["bowl_estimates"],
                ),
            )
            if updated.rowcount != 1:
                raise RuntimeError("Clip changed during processing")
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("database", "recordings", "manifest"):
        p.add_argument(name, type=Path)
    p.add_argument("--save", action="store_true")
    args = p.parse_args()
    entries = json.loads(args.manifest.read_text())
    if len({e["clip"] for e in entries}) != len(entries):
        raise ValueError("Use one entry per clip")
    db = sqlite3.connect(
        args.database.resolve().as_uri() + ("?mode=rw" if args.save else "?mode=ro"),
        uri=True,
    )
    db.row_factory = sqlite3.Row
    for i, entry in enumerate(entries):
        results = process(db, args.recordings, entry, args.save)
        print(
            i, [(round(r["low"], 2), round(r["high"], 2)) for r in results] or "unknown"
        )
    db.close()
