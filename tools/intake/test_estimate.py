import cv2
from datetime import datetime, timedelta
import unittest
from estimate import allocation, visits, surface_change
import numpy as np


class EstimateTests(unittest.TestCase):
    def test_split(self):
        results = allocation(60, 30, 10, 0.25, [("a", 2, 1), ("b", 1, 1), (None, 1, 1)])
        self.assertEqual(results, {"a": 5, "b": 2.5, None: 2.5})
        self.assertEqual(
            allocation(10, 4, 0, 0.5, [("a", 2, 1), ("b", 1, 1)]), {"a": 2, "b": 1}
        )

    def test_gaps(self):
        self.assertIsNone(allocation(10, 2, None, 0.5, []))
        self.assertEqual(allocation(10, 2, 0, 0.5, [("a", 10, None)]), {None: 4})
        self.assertIsNone(allocation(10, 12, 0, 0.5, []))

    def test_group(self):
        t = datetime(2025, 1, 1)
        clip = [[(3, 0.2, 0)] * 10, [(0, 0.2, 1)] * 10]
        groups = visits([t + timedelta(seconds=s) for s in (190, 30, 0)], [clip] * 3, 2)
        self.assertEqual(groups, [[(2, [5, 0]), (1, [5, 0])], [(0, [5, 0])]])

    def test_surface(self):
        clear = np.zeros((100, 100, 3), dtype=np.uint8)
        full = clear.copy()
        for i in range(10, 95, 20):
            cv2.circle(full, (45, i), 2, (0, 40, 255), -1)

        def check(a, b):
            return surface_change(a, b, np.ones((100, 100), bool), [2, 3, 4])

        self.assertIsNone(check([full] * 3, [full] * 3))
        self.assertIsNone(check([full, clear, full], [clear] * 3))
        self.assertEqual(check([full] * 3, [clear] * 3), (5, 5))
