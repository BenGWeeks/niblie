import unittest

import numpy as np

from bowl_contact import active_samples, contact_seconds
from video import prompts, separate_visits, windows


class VideoTests(unittest.TestCase):
    def setUp(self):
        self.pets = ["a", "b", "c"]
        self.masks = np.zeros((3, 12, 20, 40), bool)
        self.bowls = [
            {"crop": (x, 10, 15, 10), "rimPatches": [(x, 7, 5, 3), (x + 5, 7, 5, 3)]}
            for x in (0, 20)
        ]
        self.active = np.zeros((2, 12), bool)

    def intervals(self, heads=()):
        return windows(self.pets, self.masks, self.bowls, self.active, heads)

    def test_background_pause_two_bowls_and_handoff(self):
        self.masks[0, :6, 6:, :15] = True
        self.masks[1, :, 6:, 20:] = True
        self.masks[2, :6, :5, :15] = True
        self.masks[2, 6:, 6:, :15] = True
        self.active[:, 2:10] = True
        self.active[0, 4] = False
        left, right = self.intervals()
        self.assertEqual(
            left,
            [
                {"pet": "a", "start": 1, "end": 2},
                {"pet": "a", "start": 2.5, "end": 3},
                {"pet": "c", "start": 3, "end": 5},
            ],
        )
        self.assertEqual(right, [{"pet": "b", "start": 1, "end": 5}])

    def test_crossed_tracks_require_specific_review(self):
        self.masks[:2, :, 6:, :15] = True
        self.active[0, :3] = True
        left, _ = self.intervals(
            [{"bowl": 0, "sample": 1, "petId": "b", "reviewed": True}]
        )
        self.assertEqual([r["pet"] for r in left], [None, "b", None])
        with self.assertRaises(ValueError):
            self.intervals([{"bowl": 0, "sample": 1, "petId": "b", "reviewed": False}])

    def test_no_double_count_or_background_assignment(self):
        self.active[:, :] = True
        self.masks[0, :6, 6:, :] = True
        self.masks[1, 6:, :6, :] = True
        for bowl in self.intervals():
            self.assertEqual(bowl, [{"pet": None, "start": 0, "end": 6}])

    def test_no_activity_no_duration(self):
        self.masks[0, :, :, :] = True
        self.assertEqual(self.intervals(), [[], []])
        obs = [[0, 0, 1]] * 4 + [[3, 0.3, 0]] * 5 + [[0, 0, 1]] * 4
        self.assertEqual(contact_seconds(obs, 2), 2.5)
        self.assertEqual(active_samples(obs, 2), [False] * 4 + [True] * 5 + [False] * 4)

    def test_rescale_reviewed_frame(self):
        labels = [
            {
                "petId": "a",
                "preview": {"frame": 6, "phase": "middle", "box": [-1, 12, 612, 542]},
            }
        ]
        self.assertEqual(
            prompts(labels, 30, (60, 270, 480, 3)), [(32, [0, 6, 306, 270])]
        )
        labels[0]["preview"]["phase"] = "start"
        self.assertEqual(prompts(labels, 30, (60, 270, 480, 3))[0][0], 30)
        with self.assertRaises(ValueError):
            prompts(labels, 30, (12, 270, 480, 3))

    def test_changes_split_short_gaps_and_do_not_count_waiting(self):
        def contact(pet):
            return [{"pet": pet, "start": 1, "end": 4}]

        runs = separate_visits(
            [
                (45, [contact("b"), contact("a")]),
                (0, [contact("a"), contact("b")]),
                (30, [contact("b"), []]),
                (50, [contact(None), []]),
                (60, [contact("b"), []]),
            ]
        )
        self.assertEqual(
            [(r["pet"], r["activeSeconds"]) for r in runs if r["bowl"] == 0],
            [("a", 3), ("b", 6), (None, 3), ("b", 3)],
        )
        with self.assertRaises(ValueError):
            separate_visits([(0, [contact("a")]), (1, [contact("b")])])
