# Synthetic gateway feed

Use only with a dedicated, isolated Niblie demo volume. The refresh owns **all**
recordings in this fixture. Never mount a household volume or connect a real
camera or feeder. Keep the volume outside the checkout.

Start with a migrated demo.db containing one organization named `Niblie Demo`,
one simulated device with ID `demo-station` and stream key `demo`, and one
pet with ID `demo-cat-2`. Provision the viewer separately. These tools do
not create accounts, change authentication or start a camera service.

Run from the repository root with Bun, a sans-serif font (e.g. DejaVu Sans), the web dependencies, FFmpeg,
Python 3.10+ and a trusted, writable DEMO_DIR pointing at the isolated volume.

```bash
(
set -eo pipefail
: "${DEMO_DIR:?Set a dedicated demo directory}"
(cd apps/web && bun install --frozen-lockfile)
mkdir -p "$DEMO_DIR/recordings"
clip="$DEMO_DIR/recordings/miso-demo.mp4"
test ! -e "$clip"
stage=$(mktemp -d "$DEMO_DIR/recordings/render.XXXXXXXX")
bun scripts/demo-feed/render.cjs | ffmpeg -n -framerate 18 -f image2pipe -i pipe:0 \
  -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$stage/clip.mp4"
mv "$stage/clip.mp4" "$clip"
rmdir "$stage"
printf '%s\n' 'Niblie Demo' > "$DEMO_DIR/.synthetic-feed"
python3 scripts/demo-feed/refresh.py "$DEMO_DIR"
)
```

Schedule only the last command every minute. The latest preview and up to
16 three-hourly events share one ten-second animation. Each run replaces
stale entries in a transaction, including after downtime. Playback uses
the gateway's normal authenticated recording routes.

Run `python3 -B -m unittest discover -s scripts/demo-feed` for boundary,
two-week time jump, rollback and isolation tests.
