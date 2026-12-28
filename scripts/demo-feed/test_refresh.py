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
        migrations = Path(__file__).resolve().parents[2] / "apps/web/drizzle"
        for migration in sorted(migrations.glob("*.sql")):
            self.db.executescript(migration.read_text())
        self.db.executescript("""
            PRAGMA foreign_keys=ON;
            INSERT INTO organization(id,name,slug,created_at) VALUES ('demo','Niblie Demo','demo',0);
            INSERT INTO device(id,household_id,name,kind,stream_key,created_at)
                VALUES ('demo-station','demo','Demo','camera','demo',0);
            INSERT INTO pet(id,household_id,name,species,created_at)
                VALUES ('demo-cat-2','demo','Miso','cat',0);
        """)

    def rows(self):
        return self.db.execute("SELECT id, filename, started_at, source FROM recording ORDER BY id").fetchall()

    def test_window(self):
        for delta in (0, 10_000, 80_000, 14 * 8 * STEP, 14 * 8 * STEP + 90_000):
            now = 100 * STEP + delta
            refresh(self.root, now)
            rows = self.rows()
            self.assertIn(len(rows), (16, 17))
            self.assertEqual(max(row[2] for row in rows), now - 10_000)
            for row in rows:
                self.assertEqual(row[1], CLIP)
                self.assertEqual(row[3], "synthetic")
                self.assertGreater(row[2], now - 16 * STEP)
            refresh(self.root, now)
            self.assertEqual(rows, self.rows())

    def test_refuse_mixed_data(self):
        refresh(self.root, 100 * STEP)
        with self.db:
            self.db.execute("UPDATE recording SET filename='other' WHERE id=(SELECT max(id) FROM recording)")
        original = self.rows()
        with self.assertRaises(ValueError):
            refresh(self.root, 200 * STEP)
        self.assertEqual(original, self.rows())

    def test_refuse_other_household(self):
        with self.db:
            self.db.execute("INSERT INTO organization(id,name,slug,created_at) VALUES ('other','Other','other',0)")
        with self.assertRaises(ValueError):
            refresh(self.root, 100 * STEP)
        self.assertFalse(self.rows())

    def test_require_opt_in(self):
        (self.root / ".synthetic-feed").unlink()
        with self.assertRaises(FileNotFoundError):
            refresh(self.root, 100 * STEP)

    def test_device_mismatch(self):
        with self.db:
            self.db.execute("UPDATE device SET stream_key='other'")
        with self.assertRaises(ValueError):
            refresh(self.root, 100 * STEP)

    def test_invalid_clip(self):
        clip = self.root / "recordings" / CLIP
        clip.write_bytes(b"")
        with self.assertRaises(ValueError):
            refresh(self.root, 100 * STEP)
        clip.unlink()
        clip.symlink_to(self.root / ".synthetic-feed")
        with self.assertRaises(ValueError):
            refresh(self.root, 100 * STEP)
