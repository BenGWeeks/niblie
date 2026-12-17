"""Reject private runtime artifacts and concrete home-network addresses in Git."""
import pathlib
import re
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parents[1]
paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
failures = []
for name in filter(None, paths):
    path = pathlib.PurePosixPath(name)
    if any(part in {"data", ".bridge", ".claude", ".codex", "node_modules"} for part in path.parts):
        failures.append((name, "private/runtime directory"))
    if ".local." in name or path.suffix in {".db", ".sqlite", ".mp4", ".apk", ".ipa", ".pem", ".key", ".log"}:
        failures.append((name, "private/runtime file"))
    if path.name.startswith(".env") and path.name != ".env.example":
        failures.append((name, "environment credentials"))
    file = root / name
    try:
        text = file.read_text()
    except (UnicodeDecodeError, FileNotFoundError):
        continue
    if re.search(r"\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b", text):
        failures.append((name, "concrete private network address; use documentation addresses"))
    if re.search(r"/home/(?!developer/|example/)[a-zA-Z0-9_-]+/", text):
        failures.append((name, "personal filesystem path"))
for name, reason in failures:
    print(f"{name}: {reason}")
if failures:
    sys.exit(1)
print("Public artifact checks passed. Review screenshots and personal identifiers separately.")
