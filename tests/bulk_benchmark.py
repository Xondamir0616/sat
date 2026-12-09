"""Opt-in fixture benchmark; includes a streamed loopback upload and worker RSS sampling on Linux."""

import http.client
import json
import os
import tempfile
import threading
import time
import uuid
from pathlib import Path
from bulk_tests import synthetic_pdf, question
from bulk_api import ACTIVE, LOCK
from server import create


def measure(server, path, kind, root, exercise_pause=False):
    port = server.server_port
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=180)
    start = time.monotonic()
    headers = {
        "Origin": f"http://127.0.0.1:{port}",
        "X-SAT-Library": token,
        "Content-Type": "application/pdf" if kind == "pdf" else "application/json",
        "Content-Length": str(path.stat().st_size),
    }
    with path.open("rb") as f:
        conn.request(
            "POST",
            f"/api/library/upload?name=Fixture&kind={kind}",
            body=f,
            headers=headers,
        )
        r = conn.getresponse()
        body = json.load(r)
        assert r.status == 200, body
    job = body["id"]
    peak = 0
    from bulk_store import connection, publish

    paused = False
    while True:
        with LOCK:
            proc = ACTIVE.get((root, job))
            if proc:
                try:
                    stat = Path(f"/proc/{proc.pid}/status").read_text()
                    peak = max(peak, int(stat.split("VmHWM:")[1].split()[0]))
                except (FileNotFoundError, IndexError):
                    pass
        with connection(root) as db:
            j = db.execute("SELECT * FROM jobs WHERE id=?", (job,)).fetchone()
        if (
            exercise_pause
            and not paused
            and 0 < j["processed"]
            and j["state"] == "running"
        ):
            for action in ("cancel", "resume"):
                conn.request(
                    "POST",
                    f"/api/library/{action}?job={job}",
                    body="{}",
                    headers={
                        **headers,
                        "Content-Type": "application/json",
                        "Content-Length": "2",
                    },
                )
                resp = conn.getresponse()
                assert resp.status == 200, resp.read()
                resp.read()
                if action == "cancel":
                    with connection(root) as db:
                        cp, state = db.execute(
                            "SELECT processed,state FROM jobs WHERE id=?", (job,)
                        ).fetchone()
                        assert state == "paused" and cp >= j["processed"]
                        print("Paused at checkpoint", cp, flush=True)
            paused = True
        if j["state"] not in ("running", "queued"):
            break
        if time.monotonic() - start > 240:
            raise TimeoutError("Worker did not finish")
        time.sleep(0.025)
    assert j["state"] == "preview", dict(j)
    assert paused or not exercise_pause
    with connection(root) as db:
        counts = dict(
            db.execute(
                "SELECT status,count(*) FROM candidates WHERE job=? GROUP BY status",
                (job,),
            )
        )
        added = publish(db, job)
    print(
        kind,
        round(path.stat().st_size / 1048576, 2),
        "MiB",
        j["processed"],
        "processed",
        counts,
        added,
        "elapsed",
        round(time.monotonic() - start, 2),
        "s",
        "worker peak",
        round(peak / 1024, 1),
        "MiB",
        flush=True,
    )
    return j, counts


if __name__ == "__main__":
    token = uuid.uuid4().hex
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        os.environ["SAT_LIBRARY_DIR"] = str(base / "private")
        root = Path(os.environ["SAT_LIBRARY_DIR"]) / token
        with create(0) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            pages = [
                [
                    "Question ID: synthetic-" + str(i),
                    "Section: Math",
                    "Domain: Algebra",
                    "Skill: Linear functions",
                    "Difficulty: medium",
                    "Question: Find " + str(i) + " plus one.",
                    "Correct Answer: " + str(i + 1),
                ]
                for i in range(1165)
            ]
            # A second page for 56 questions exercises continuations.
            for i in reversed(range(56)):
                pages.insert(i + 1, ["Use the displayed value.", pages[i].pop()])
            pdf = base / "large.pdf"
            synthetic_pdf(pdf, pages, padding=250 * 1048576)
            j, c = measure(server, pdf, "pdf", root, True)
            assert j["processed"] == 1221 and c == {"Needs Review": 56, "New": 1109}
            pack = base / "large.json"
            with pack.open("w") as f:
                f.write('{"schemaVersion":1,"questions":[')
                for i in range(10000):
                    if i:
                        f.write(",")
                    json.dump(question(i), f)
                f.write("]}")
            j, c = measure(server, pack, "json", root)
            assert c == {"New": 10000}
            from bulk_store import catalog, connection

            with connection(root) as db:
                assert len(catalog(db, 9900, 100)) == 100
                assert len(catalog(db, 0, 10, term="9999", collection=j["id"])) == 1
            more = base / "3000-pages.pdf"
            synthetic_pdf(
                more,
                [
                    [
                        f"Question ID: big-{i}",
                        "Section: Math",
                        "Domain: Algebra",
                        "Skill: Linear functions",
                        "Difficulty: easy",
                        f"Question: What is {i} times two?",
                        "Correct Answer: " + str(2 * i),
                    ]
                    for i in range(3000)
                ],
            )
            j, c = measure(server, more, "pdf", root)
            assert j["processed"] == 3000 and c == {"New": 3000}
            server.shutdown()
