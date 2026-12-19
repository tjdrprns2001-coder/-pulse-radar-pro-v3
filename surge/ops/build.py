"""Build the private zipapp from an extracted GitHub artifact, outside Git."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile

ops = Path(__file__).resolve().parent
surge = ops.parent
seed, dest = map(Path, sys.argv[1:])
files = {p.name: p for p in (ops / "pulse-surge.service",
         ops / "pulse-surge.timer", surge / "scanner.py", surge / "validate.py",
         surge / "live_smoke.py", surge / "requirements.txt")}
files.update({"tests/" + p.name: p for p in (surge / "tests").glob("test_*.py")})
files["ops/worker.py"] = ops / "worker.py"
files["seed.sqlite"] = seed
with zipfile.ZipFile(dest, "x", compression=zipfile.ZIP_DEFLATED) as bundle:
    bundle.write(ops / "install.py", "__main__.py")
    manifest = {}
    for name, path in files.items():
        data = path.read_bytes()
        manifest[name] = hashlib.sha256(data).hexdigest()
        bundle.writestr(name, data)
    bundle.writestr("manifest.json", json.dumps(manifest))
