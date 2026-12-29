"""Offline bowl contact signals. Motion does not measure food intake."""

import cv2
import numpy as np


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


def active_samples(observations, fps):
    # Count sampled intervals with sustained rim occlusion and local movement.
    active = np.array(
        [n >= 2 and motion > 0.05 for n, motion, _ in observations], dtype=np.uint8
    )
    if len(active) < fps * 2:
        return [False] * len(active)
    moving = np.convolve(active, np.ones(round(fps * 2)), mode="same") >= 2
    return [bool(x and row[0] >= 2) for x, row in zip(moving, observations)]


def contact_seconds(observations, fps):
    return sum(active_samples(observations, fps)) / fps
