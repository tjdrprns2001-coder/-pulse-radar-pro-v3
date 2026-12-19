import json
import sqlite3
import unittest
from unittest.mock import patch
import subprocess
from pathlib import Path
import os
import tempfile
import shutil

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ops"))
import worker
import validate


class MigrationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.addCleanup(os.chdir, Path.cwd())
        self.root = root
        for name, value in (("ROOT", root), ("DB", root / "signals.sqlite")):
            override = patch.object(worker, name, value)
            override.start()
            self.addCleanup(override.stop)
        validate.connect(worker.DB).close()
        (root / "validation.json").write_text("previous")

    def collect(self, lag=10, prices=True):
        db = sqlite3.connect(worker.DB)
        with db:
            payload = dict(universe_count=2, errors=[], observation_lag_seconds=lag)
            db.execute("INSERT INTO scans VALUES (100,?)", (json.dumps(payload),))
            if prices:
                db.execute("INSERT INTO prices VALUES ('TEST',100,10)")
        db.close()

    def test_http_failure_preserves_report(self):
        with patch.object(subprocess, "run", side_effect=subprocess.CalledProcessError(1, "collect")):
            with self.assertRaises(subprocess.CalledProcessError):
                worker.run()
        self.assertEqual(Path("validation.json").read_text(), "previous")

    def test_invalid_report_preserves_previous(self):
        def invoke(cmd, **kwargs):
            if "collect" in cmd:
                self.collect()
            else:
                Path(cmd[-1]).write_text("{}")
        with patch.object(subprocess, "run", side_effect=invoke):
            with self.assertRaisesRegex(RuntimeError, "Invalid report"):
                worker.run()
        self.assertEqual(Path("validation.json").read_text(), "previous")

    def test_no_prices(self):
        self.collect(prices=False)
        with sqlite3.connect(worker.DB) as db, self.assertRaisesRegex(RuntimeError, "usable"):
            worker.verify(db, 0)

    def test_stale(self):
        self.collect(lag=901)
        with sqlite3.connect(worker.DB) as db, self.assertRaisesRegex(RuntimeError, "Stale"):
            worker.verify(db, 0)

    def test_no_new_scan(self):
        self.collect()
        with sqlite3.connect(worker.DB) as db, self.assertRaisesRegex(RuntimeError, "newer"):
            worker.verify(db, 100)

    def test_success_with_real_report(self):
        for name in ("validate.py", "scanner.py"):
            shutil.copyfile(Path(validate.__file__).with_name(name), self.root / name)
        run = subprocess.run
        def invoke(cmd, **kwargs):
            if "collect" in cmd:
                self.collect()
            else:
                run(cmd, **kwargs)
        with patch.object(subprocess, "run", side_effect=invoke):
            worker.run()
        self.assertEqual(json.loads(Path("validation.json").read_text()), [])
