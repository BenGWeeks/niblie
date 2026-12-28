"""Refresh only the isolated demo fixture, in one SQLite transaction."""
import argparse
import sqlite3
import time
import uuid
from contextlib import closing
from pathlib import Path

STEP = 3 * 60 * 60 * 1000
CLIP = "miso-demo.mp4"


def slots(now):
    # Leave time for a completed ten-second clip, even at a UTC boundary.
    latest = now - 10_000
    anchor = latest // STEP * STEP
    return [latest] + [anchor - i * STEP for i in range(16)
                       if now - 16 * STEP < anchor - i * STEP < latest - 60_000]


def refresh(root, now):
    root = root.resolve(strict=True)
    database = root / "demo.db"
    media = root / "recordings" / CLIP
    marker = root / ".synthetic-feed"
    for path in (database, media, marker):
        if path.resolve(strict=True) != path or not path.is_file():
            raise ValueError("Expected regular files inside the demo directory")
    if marker.read_text().strip() != "Niblie Demo" or not media.stat().st_size:
        raise ValueError("Missing demo opt-in or empty clip")

    with closing(sqlite3.connect(database.as_uri() + "?mode=rw", uri=True, timeout=8)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        homes = db.execute("SELECT id, name FROM organization").fetchall()
        if len(homes) != 1 or homes[0][1] != "Niblie Demo":
            raise ValueError("Expected only the demo household")
        home = homes[0][0]
        devices = db.execute("SELECT id, household_id, stream_key FROM device").fetchall()
        pets = db.execute("SELECT id, household_id FROM pet").fetchall()
        if devices != [("demo-station", home, "demo")] or pets != [("demo-cat-2", home)]:
            raise ValueError("Unexpected device or pet")

        events = {}
        for index, stamp in enumerate(slots(now)):
            label = str(stamp) if index else "preview"
            key = str(uuid.uuid5(uuid.NAMESPACE_URL, "niblie-demo/" + label))
            events[key] = stamp

        for key, owner, device, filename in db.execute(
            "SELECT id, household_id, device_id, filename FROM recording"
        ).fetchall():
            if (owner, device, filename) != (home, "demo-station", CLIP):
                raise ValueError("Unexpected recording in demo fixture")
            if key not in events:
                db.execute("DELETE FROM recording WHERE id=?", (key,))

        db.executemany(
            """INSERT INTO recording
               (id, household_id, device_id, pet_id, pet_ids, animal_review,
                filename, started_at, duration_seconds, source, reviewed)
               VALUES (?, ?, 'demo-station', 'demo-cat-2', '["demo-cat-2"]',
                       'animals', ?, ?, 10, 'synthetic', 0)
               ON CONFLICT(id) DO UPDATE SET started_at=excluded.started_at""",
            [(key, home, CLIP, stamp) for key, stamp in events.items()],
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("demo_directory", type=Path)
    refresh(parser.parse_args().demo_directory, time.time_ns() // 1_000_000)
