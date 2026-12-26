"""Local SQLite import -> catalog -> numbered forms -> lookup -> grading and backup."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import uuid

from bulk_tests import ROOT, initialize, source, run, connection, publish, question
from server import create

with tempfile.TemporaryDirectory() as tmp:
    os.environ["SAT_LIBRARY_DIR"] = tmp
    token = uuid.uuid4().hex
    root = Path(tmp) / token
    initialize(root)
    bank = json.loads((ROOT / "web/data/questions.json").read_text(encoding="utf-8"))["questions"]
    rw = [q for q in bank if q["section"] == "Reading and Writing"]
    reading = []
    for n in range(1300):
        item = rw[n % len(rw)].copy()
        item.update(id=f"reading-{n}", stem=f"{item['stem']} (sample {n})")
        reading.append(item)
    for name, items in [("reading",reading), ("math",[question(i) for i in range(1165)])]:
        source(root, name, "json", json.dumps({"schemaVersion":1,"questions":items}).encode())
        run(root, name)
        with connection(root) as db:
            result = publish(db, name)
            assert result == {"New":len(items)}, result
    with create(0) as server:
        url = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            subprocess.run(["node","tests/forms_integration.mjs",url,token],cwd=ROOT,check=True,timeout=60)
        finally:
            server.shutdown()
            thread.join()
