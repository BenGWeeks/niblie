"""Offline, exploratory bowl observations. No control or database access."""

from collections import defaultdict
from math import isfinite
import cv2
import numpy as np


def histogram_peaks(image, radius):
    """Visible kibble tops only. Requires a clear, single-layer, calibrated view."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype(np.float32)
    blur = lambda s: cv2.GaussianBlur(gray, (0, 0), s)
    contrast = blur(radius * 0.40) - blur(radius * 0.95)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1,) * 2)
    maxima = (contrast >= cv2.dilate(contrast, kernel)) & (contrast >= 6)
    # Count a flat peak once even if multiple neighbouring pixels tie.
    _, _, _, centers = cv2.connectedComponentsWithStats(maxima.astype(np.uint8))
    out = np.zeros_like(maxima)
    x, y = np.rint(centers[1:]).astype(int).T
    out[y, x] = True
    return out


def allocation(before, after, added, grams_per_piece, evidence):
    """Conserve the visible difference. Unidentified contributors retain a share.

    evidence holds (identity or None, active seconds, measured pieces/second)
    for each participant at a single bowl. Omit an unknown rate only when all
    contributors are unknown. Never infer an individual rate from visit length.
    """
    if (
        any(
            v is None or not isfinite(v) or v < 0
            for v in (before, after, added, grams_per_piece)
        )
        or not grams_per_piece
    ):
        return None
    delta = before + added - after
    if delta <= 0:
        return None
    grams = delta * grams_per_piece
    weights = defaultdict(float)
    for identity, seconds, rate in evidence:
        if (
            rate is None
            or not isfinite(rate)
            or not isfinite(seconds)
            or rate <= 0
            or seconds < 0
        ):
            return {None: grams}
        weights[identity] += seconds * rate
    total = sum(weights.values())
    if not total:
        return {None: grams}
    return {name: grams * score / total for name, score in weights.items()}


class Bowl:
    """Reference patches span the back rim. Body movement alone is insufficient."""

    def __init__(self, patches, interior, references):
        self.patches = patches
        self.interior = interior
        self.references = [
            [self.patch(frame, roi) for frame in references] for roi in patches
        ]

    @staticmethod
    def patch(gray, rect):
        x, y, w, h = rect
        return gray[y : y + h, x : x + w]

    def visible(self, gray):
        scores = []
        for roi, refs in zip(self.patches, self.references):
            patch = self.patch(gray, roi)
            scores.append(
                max(
                    float(cv2.matchTemplate(patch, r, cv2.TM_CCOEFF_NORMED)[0, 0])
                    for r in refs
                )
            )
        return np.asarray(scores)

    def observations(self, frames):
        previous = None
        out = []
        for frame in frames:
            patch = self.patch(frame, self.interior)
            motion = (
                0
                if previous is None
                else float(np.mean(cv2.absdiff(previous, patch) > 18))
            )
            previous = patch
            scores = self.visible(frame)
            out.append(
                [
                    int(sum(scores < 0.48)),
                    round(motion, 3),
                    round(float(np.mean(scores)), 3),
                ]
            )
        return out


def contact_seconds(observations, fps):
    # Count sampled intervals with sustained rim occlusion and local movement.
    active = np.array(
        [n >= 2 and motion > 0.05 for n, motion, _ in observations], dtype=np.uint8
    )
    if len(active) < fps * 2:
        return 0
    moving = np.convolve(active, np.ones(round(fps * 2)), mode="same") >= 2
    return sum(bool(x and row[0] >= 2) for x, row in zip(moving, observations)) / fps


def visits(times, observations, fps, gap=120):
    """Group active clips by start time, retaining each bowl separately."""
    if fps < 1 or len(times) != len(observations) or gap < 0:
        raise ValueError("Check sample rate, gap and clip count")
    groups = []
    for i in sorted(range(len(times)), key=times.__getitem__):
        seconds = [contact_seconds(row, fps) for row in observations[i]]
        if max(seconds, default=0) < 2:
            continue
        if not groups or (times[i] - times[groups[-1][-1][0]]).total_seconds() > gap:
            groups.append([])
        groups[-1].append((i, seconds))
    return groups


def surface_change(before, after, mask, radii, added=0):
    """Spread of visible peak losses across masks and scales, never total intake."""
    if min(len(before), len(after)) < 3 or len(radii) < 3:
        return None

    def counts(frame):
        b, _, r = cv2.split(frame)
        out = []
        for scale in radii:
            peaks = histogram_peaks(frame, scale)
            out.extend([peaks.sum(), (peaks & mask & (r > b)).sum()])
        return out

    a, b = [
        np.array([counts(f) for f in batch], dtype=float) for batch in (before, after)
    ]
    delta = np.median(a, axis=0) + added - np.median(b, axis=0)
    noise = np.maximum(np.ptp(a, axis=0), np.ptp(b, axis=0))
    if np.any(delta < 3) or np.any(delta <= noise):
        return None
    return float(delta.min()), float(delta.max())


def rate_band(samples, starter):
    """Robust rolling individual rate with an explicit provisional range."""
    if not (
        len(starter) == 2 and 0 < starter[0] <= starter[1] and isfinite(starter[1])
    ):
        raise ValueError("Provide a finite positive starter range")
    valid = [r for r in samples if r > 0 and isfinite(r)][:9]
    # Blend early observations with the provisional range. No feedback from predictions.
    if len(valid) < 3:
        return min([starter[0], *valid]), max([starter[1], *valid]), "starter"
    center = float(np.median(valid))
    spread = max(float(np.median(np.abs(np.array(valid) - center))) * 2, center * 0.15)
    return max(center * 0.1, center - spread), center + spread, "calibrated"


def counted_change(before, added, after):
    if any(type(v) is not int or v < 0 for v in (before, added, after)):
        return None
    return max(0, before + added - after)
