import unittest
import numpy as np
import cv2
from process import evaluate, process
from estimate import rate_band
import sqlite3, tempfile, json
from pathlib import Path


class VisitTests(unittest.TestCase):
    def setUp(self):
        self.frame = np.zeros((80, 80, 3), np.uint8)
        self.frames = [[self.frame] * 3] * 2
        self.person = dict(
            pet="a", activeSeconds=40, eatingConfirmed=True, starter=[0.1, 0.3]
        )
        self.bowl = dict(
            clearSingleLayer=True,
            beforePieces=12,
            addedPieces=5,
            afterPieces=9,
            crop=[0, 0, 80, 80],
            participants=[self.person],
        )

    def estimate(self, history=None):
        return evaluate(self.frames, [self.bowl], ["a", "b", "c"], 0.25, False, history)

    def test_partial(self):
        self.assertEqual(
            self.estimate(), [dict(pet="a", low=2, high=2, method="counted", rate=0.2)]
        )
        self.bowl["afterPieces"] = 17
        self.assertEqual(self.estimate(), [])
        self.bowl["addedPieces"] = None
        self.assertEqual(self.estimate(), [])

    def test_automatic_surface(self):
        before = self.frame.copy()
        for x in range(10, 71, 15):
            cv2.circle(before, (x, 40), 2, (0, 40, 255), -1)
        self.frames[0] = [before] * 3
        self.bowl.update(radius=3, addedPieces=0, beforePieces=None, afterPieces=None)
        result = self.estimate()[0]
        self.assertEqual(result["low"], 1.25)
        self.assertNotIn("rate", result)

    def test_uncertainty(self):
        self.bowl["clearSingleLayer"] = False
        self.assertEqual(self.estimate(), [])
        self.bowl["foodVisible"] = True
        self.assertEqual(
            self.estimate(), [dict(pet="a", low=1, high=3, method="starter")]
        )
        self.assertEqual(
            self.estimate({"a": [0.2, 0.2, 0.3]})[0]["method"], "calibrated"
        )
        self.assertNotIn("rate", self.estimate()[0])
        self.person["eatingConfirmed"] = False
        self.assertEqual(self.estimate(), [])

    def test_shared(self):
        self.bowl["participants"] += [
            dict(self.person, pet="b", activeSeconds=20),
            dict(self.person, pet=None, activeSeconds=20),
        ]
        result = self.estimate()
        self.assertEqual([x["low"] for x in result], [1, 0.5])
        self.assertTrue(all("rate" not in r for r in result))

    def test_outlier(self):
        self.assertEqual(rate_band([0.2, 0.2, 9], [0.1, 0.3])[2], "calibrated")
        self.assertLess(rate_band([0.2, 0.2, 9], [0.1, 0.3])[1], 0.25)

    def test_reviewed_motion(self):
        from process import timed_bowls, sample

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "motion.mp4"
            writer = cv2.VideoWriter(
                str(path), cv2.VideoWriter_fourcc(*"mp4v"), 6, (80, 80)
            )
            image = self.frame.copy()
            image[:20, 0:40] = 200
            for i in range(60):
                frame = image.copy()
                if 12 <= i < 42:
                    frame[:40] = 255 - frame[:40]
                    frame[40:, :] = 255 if i % 2 else 20
                writer.write(frame)
            writer.release()
            self.person.pop("activeSeconds")
            self.bowl["rimPatches"] = [[0, 0, 20, 40], [21, 0, 18, 40]]
            frames = sample(path, 0, 10)
            timed = timed_bowls(path, 0, 10, [self.bowl], frames)
            seconds = timed[0]["participants"][0]["activeSeconds"]
            self.assertTrue(4 <= seconds <= 6, seconds)
            self.assertNotIn("activeSeconds", self.person)

    def test_import(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            video = cv2.VideoWriter(
                str(root / "demo.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), 5, (80, 80)
            )
            for _ in range(250):
                video.write(self.frame)
            video.release()
            db = sqlite3.connect(":memory:")
            db.row_factory = sqlite3.Row
            db.executescript("""
            CREATE TABLE recording(household_id,device_id,id,animal_review,identity_reviewed_at,filename,started_at,duration_seconds,pet_ids,pet_id,bowl_estimates);
            INSERT INTO recording VALUES('h','cam','x','animals',20,'demo.mp4',100,50,'["a"]','a',NULL);
            CREATE TABLE device_food(household_id,device_id,food_id,calibration_id,starts_at,ends_at);
            INSERT INTO device_food VALUES('h','f','food','cal',10,NULL);
            CREATE TABLE food_calibration(household_id,food_id,id,sample_milligrams,sample_pieces);
            INSERT INTO food_calibration VALUES('h','food','cal',1000,4);
            CREATE TABLE scheduled_output(household_id,device_id,reported_at);
            CREATE TABLE manual_feed(household_id,device_id,requested_at,reported_at);
            """)
            entry = dict(
                household="h",
                camera="cam",
                clip="x",
                feeder="f",
                window=[0, 50],
                bowls=[self.bowl],
            )
            self.assertEqual(
                process(db, root, dict(entry, household="other"), True), []
            )
            self.assertEqual(process(db, root, entry)[0]["rate"], 0.2)
            self.assertIsNone(
                db.execute("SELECT bowl_estimates FROM recording").fetchone()[0]
            )
            for _ in range(2):
                process(db, root, entry, True)
            record = json.loads(
                db.execute("SELECT bowl_estimates FROM recording").fetchone()[0]
            )
            self.assertEqual(len(record["portions"]), 1)
            self.assertEqual(record["portions"][0]["high"], 2)
            db.close()
