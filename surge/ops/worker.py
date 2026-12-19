"""Single writer. Check data and replace only a complete JSON report."""
import fcntl
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "signals.sqlite"


def latest(db):
    return db.execute("SELECT MAX(ts) FROM scans").fetchone()[0] or 0


def verify(db, previous):
    ts = latest(db)
    if ts <= previous:
        raise RuntimeError("No newer scan")
    count = db.execute("SELECT count(*) FROM prices WHERE ts=?", (ts,)).fetchone()[0]
    payload = json.loads(db.execute("SELECT payload FROM scans WHERE ts=?", (ts,)).fetchone()[0])
    if not count or payload["universe_count"] <= len(payload["errors"]):
        raise RuntimeError("No usable observations")
    if not 0 <= payload["observation_lag_seconds"] <= 900:
        raise RuntimeError("Stale scan, no fresh signal")
    print(f"VERIFIED ts={ts} prices={count} errors={len(payload['errors'])}", flush=True)


def run():
    os.chdir(ROOT)
    lock = open("writer.lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if not DB.is_file():
        raise RuntimeError("Missing state, refusing empty restart")
    db = sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True)
    try:
        previous = latest(db)
        cmd = [sys.executable, "validate.py"]
        subprocess.run(cmd + ["collect", "--once", "--db", str(DB)], check=True)
        verify(db, previous)
        tmp = ROOT / "validation.tmp"
        tmp.unlink(missing_ok=True)
        subprocess.run(cmd + ["report", "--db", str(DB), "--output", str(tmp)],
                       check=True, stdout=subprocess.DEVNULL)
        if not isinstance(json.loads(tmp.read_text()), list):
            raise RuntimeError("Invalid report")
        tmp.replace("validation.json")
        print("REPORT OK", flush=True)
    finally:
        db.close()
        lock.close()


if __name__ == "__main__":
    run()
