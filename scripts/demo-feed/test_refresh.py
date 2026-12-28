import sqlite3
import tempfile
import unittest
from pathlib import Path

from refresh import CLIP, STEP, refresh


class DemoFeed(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "recordings").mkdir()
        (self.root / "recordings" / CLIP).write_bytes(b"fixture")
        (self.root / ".synthetic-feed").write_text("Niblie Demo")
        self.db = sqlite3.connect(self.root / "demo.db")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE organization(id, name);
            INSERT INTO organization VALUES ('demo', 'Niblie Demo');
            CREATE TABLE device(id, household_id, stream_key);
            INSERT INTO device VALUES ('demo-station', 'demo', 'demo');
            CREATE TABLE pet(id, household_id);
            INSERT INTO pet VALUES ('demo-cat-2', 'demo');
            CREATE TABLE recording(id TEXT PRIMARY KEY, household_id, device_id,
                pet_id, pet_ids, animal_review, filename, started_at, duration_seconds,
                source, reviewed);
        """)

    def rows(self):
        return self.db.execute("SELECT * FROM recording ORDER BY id").fetchall()

    def test_window(self):
        for delta in (0, 10_000, 80_000, 14 * 8 * STEP, 14 * 8 * STEP + 90_000):
            now = 100 * STEP + delta
            refresh(self.root, now)
            rows = self.rows()
            self.assertIn(len(rows), (16, 17))
            self.assertEqual(max(row[7] for row in rows), now - 10_000)
            for row in rows:
                self.assertEqual(row[6], CLIP)
                self.assertGreater(row[7], now - 16 * STEP)
            refresh(self.root, now)
            self.assertEqual(rows, self.rows())

    def test_refuse_mixed_data(self):
        refresh(self.root, 100 * STEP)
        with self.db:
            self.db.execute("INSERT INTO recording(id, filename) VALUES ('extra', 'other')")
        original = self.rows()
        with self.assertRaises(ValueError):
            refresh(self.root, 200 * STEP)
        self.assertEqual(original, self.rows())

    def test_refuse_other_household(self):
        with self.db:
            self.db.execute("INSERT INTO organization VALUES ('other', 'Other')")
        with self.assertRaises(ValueError):
            refresh(self.root, 100 * STEP)
        self.assertFalse(self.rows())

    def test_require_opt_in(self):
        (self.root / ".synthetic-feed").unlink()
        with self.assertRaises(FileNotFoundError):
            refresh(self.root, 100 * STEP)
