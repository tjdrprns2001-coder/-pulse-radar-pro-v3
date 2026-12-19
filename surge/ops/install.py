"""Install a pinned, private migration bundle as ubuntu. No GitHub credentials."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import shutil
import sqlite3
import subprocess as sp
import sys
import zipfile

ROOT = Path("/home/ubuntu/.local/share/pulse-surge")
UNITS = ("pulse-surge.service", "pulse-surge.timer")
PYTHON = ROOT / "venv/bin/python"


def call(*args):
    sp.run(args, check=True)


def install():
    if pwd.getpwuid(os.getuid()).pw_name != "ubuntu" or Path.home() != Path("/home/ubuntu"):
        sys.exit("Run as ubuntu without sudo")
    if sys.version_info[:2] not in ((3, 10), (3, 11), (3, 12), (3, 13)):
        sys.exit("Python 3.10–3.13 required")
    archive = Path(sys.argv[0]).resolve()
    os.umask(0o077)
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chdir(ROOT)
    lock = open("install.lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if sp.run(["systemctl", "is-active", "--quiet", UNITS[1]]).returncode == 0:
        call("systemctl", "list-timers", UNITS[1], "--no-pager")
        return
    for name in UNITS:
        target = Path("/etc/systemd/system") / name
        if target.is_symlink() or (target.exists() and
                (not Path(name).exists() or target.read_bytes() != Path(name).read_bytes())):
            sys.exit("Unmanaged systemd unit exists: " + name)
    with zipfile.ZipFile(archive) as bundle:
        for name, digest in json.loads(bundle.read("manifest.json")).items():
            content = bundle.read(name)
            if hashlib.sha256(content).hexdigest() != digest:
                sys.exit("Integrity check failed: " + name)
            path = Path(name)
            if path.exists():
                if path.read_bytes() != content:
                    sys.exit("Existing file differs: " + name)
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    call("sudo", "-n", "true")
    if not PYTHON.exists() or sp.run([PYTHON, "-m", "pip", "--version"]).returncode:
        if sp.run([sys.executable, "-m", "venv", "venv"]).returncode:
            call("sudo", "-n", "apt-get", "install", "-y", "python3-venv")
            call(sys.executable, "-m", "venv", "venv")
    call(PYTHON, "-m", "pip", "install", "--only-binary=:all:", "-r", "requirements.txt")
    call(PYTHON, "scanner.py", "--self-test")
    print("Testing Binance access from this host", flush=True)
    call(PYTHON, "live_smoke.py", "--output", "smoke.json")
    db = Path("signals.sqlite")
    if not db.exists():
        shutil.copyfile("seed.sqlite", "restore.tmp")
        os.link("restore.tmp", db)
        Path("restore.tmp").unlink()
    with sqlite3.connect("file:signals.sqlite?mode=ro", uri=True) as conn:
        if conn.execute("PRAGMA quick_check").fetchone() != ("ok",):
            sys.exit("SQLite integrity error")
        for table in ("scans", "prices", "events"):
            print(table, conn.execute("SELECT count(*) FROM " + table).fetchone()[0], flush=True)
    for name in UNITS:
        call("sudo", "-n", "install", "-m", "0644", name, "/etc/systemd/system/" + name)
    call("sudo", "-n", "systemctl", "daemon-reload")
    print("Starting first collection. This may take up to 25 minutes.", flush=True)
    try:
        call("sudo", "-n", "systemctl", "start", UNITS[0])
    finally:
        sp.run(["sudo", "-n", "journalctl", "-u", UNITS[0], "-n", "12", "--no-pager"])
    call("sudo", "-n", "systemctl", "enable", "--now", UNITS[1])
    call("systemctl", "is-enabled", UNITS[1])
    call("systemctl", "is-active", UNITS[1])
    call("systemctl", "list-timers", UNITS[1], "--no-pager")
    print("PULSE READY", flush=True)


if __name__ == "__main__":
    install()
