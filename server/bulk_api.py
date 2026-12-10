"""Same-origin library API. Private files are never served from the web root."""

import atexit
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from bulk_store import catalog, connection, initialize, publish, stage

MIB = 1024 * 1024
WORKER = Path(__file__).with_name("bulk_worker.py")
LOCK = threading.RLock()
ACTIVE = {}
OWNED = {}
SLOTS = threading.BoundedSemaphore(2)
RENDER = threading.BoundedSemaphore(1)


def directory():
    home = Path(
        os.environ.get("LOCALAPPDATA")
        or os.environ.get("XDG_DATA_HOME")
        or Path.home() / ".local/share"
    )
    path = Path(os.environ.get("SAT_LIBRARY_DIR", home / "sat-training-lab")).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError(
            "Choose a private library directory outside the application folder."
        )
    return path


def open_library(token):
    if not re.fullmatch("[a-f0-9]{32}", token):
        raise ValueError("A browser library ID is required.")
    root = directory() / token
    with LOCK:
        if root not in OWNED:
            root.mkdir(mode=0o700, parents=True, exist_ok=True)
            owner = (root / "server.lock").open("a+b")
            try:
                if os.name == "nt":
                    import msvcrt

                    owner.seek(0)
                    msvcrt.locking(owner.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl

                    fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
                initialize(root)
                with connection(root) as db:
                    db.execute(
                        "UPDATE jobs SET state='paused',lease=NULL WHERE state IN ('queued','running')"
                    )
                    known = {r[0] for r in db.execute("SELECT DISTINCT doc FROM jobs")}
                for path in root.iterdir():
                    if (
                        re.fullmatch("[a-f0-9]{64}", path.name)
                        and path.name not in known
                        and path.is_file()
                    ):
                        path.unlink()
                for f in root.glob("*.part"):
                    f.unlink(missing_ok=True)
            except Exception:
                owner.close()
                raise
            OWNED[root] = owner
    return root


def launch(root, job):
    key = (root, job)

    def work():
        with SLOTS:
            with LOCK, connection(root) as db:
                lease = uuid.uuid4().hex
                if not db.execute(
                    "UPDATE jobs SET state='running',lease=?,heartbeat=? WHERE id=? AND state='queued'",
                    (lease, time.time(), job),
                ).rowcount:
                    return
                try:
                    proc = subprocess.Popen(
                        [
                            sys.executable,
                            "-I",
                            "-S",
                            str(WORKER),
                            str(root),
                            job,
                            str(os.getpid()),
                            lease,
                        ],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                except OSError as e:
                    db.execute(
                        "UPDATE jobs SET state='failed',error=? WHERE id=?",
                        (str(e), job),
                    )
                    return
                ACTIVE[key] = proc
            try:
                while proc.poll() is None:
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        with connection(root) as db:
                            last = db.execute(
                                "SELECT heartbeat FROM jobs WHERE id=?", (job,)
                            ).fetchone()
                        if (
                            not last
                            or time.time() - last[0]
                            > int(os.environ.get("SAT_IMPORT_STALL_SECONDS", "180"))
                            or shutil.disk_usage(root).free < 32 * MIB
                        ):
                            proc.kill()
                            proc.wait()
            finally:
                with LOCK, connection(root) as db:
                    if ACTIVE.get(key) is proc:
                        ACTIVE.pop(key)
                        db.execute(
                            "UPDATE jobs SET state='failed',error='Worker stopped; check memory, disk and time limits, then resume.' WHERE id=? AND state='running'",
                            (job,),
                        )

    threading.Thread(target=work, daemon=True).start()


@atexit.register
def stop_workers():
    with LOCK:
        for proc in ACTIVE.values():
            if proc.poll() is None:
                proc.kill()
                proc.wait()
        ACTIVE.clear()


def save_upload(h, root, size):
    if shutil.disk_usage(root).free < size + 64 * MIB:
        raise ValueError("Insufficient free disk space.")
    with tempfile.NamedTemporaryFile(dir=root, suffix=".part", delete=False) as f:
        path = Path(f.name)
        try:
            remaining = size
            digest = hashlib.sha256()
            while remaining:
                chunk = h.rfile.read(min(MIB, remaining))
                if not chunk:
                    raise ValueError("Interrupted upload")
                f.write(chunk)
                digest.update(chunk)
                remaining -= len(chunk)
        except BaseException:
            f.close()
            path.unlink(missing_ok=True)
            raise
    return path, digest.hexdigest()


def render_page(root, job, page, ocr=False):
    with connection(root) as db:
        j = db.execute(
            "SELECT doc,total FROM jobs WHERE id=? AND kind='pdf'", (job,)
        ).fetchone()
    if not j or not 1 <= page <= j["total"]:
        raise ValueError("Unknown source page")
    if not shutil.which("pdftoppm"):
        raise ValueError(
            "Install Poppler (pdftoppm) for local page previews, or attach your own answer-free PNG crop."
        )
    if ocr and not shutil.which("tesseract"):
        raise ValueError("Install Tesseract with English data to read image-only text.")
    with RENDER, tempfile.TemporaryDirectory(dir=root) as tmp:
        dest = Path(tmp) / "page"
        subprocess.run(
            [
                sys.executable,
                "-I",
                "-S",
                str(Path(__file__).with_name("page_worker.py")),
                str(root / j["doc"]),
                str(page),
                str(dest),
                "ocr" if ocr else "image",
            ],
            check=True,
            timeout=55,
            stderr=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
        )
        if ocr:
            return {"text": dest.with_suffix(".txt").read_text(encoding="utf-8")}
        return dest.with_suffix(".png").read_bytes()


def handle(h):
    try:
        route = urlsplit(h.path)
        op = route.path.removeprefix("/api/library/")
        p = dict(parse_qsl(route.query, max_num_fields=16))
        root = open_library(h.headers.get("X-SAT-Library", ""))
        job = p.get("job", "")
        limit = min(500, max(1, int(p.get("limit", "30"))))
        offset = max(0, int(p.get("offset", "0")))
        mime = "application/json"
        if h.command == "GET":
            with connection(root) as db:
                if op == "jobs":
                    result = [
                        dict(j)
                        for j in db.execute(
                            """SELECT id,name,kind,size,state,expected,total,processed,found,error,
                            (SELECT count(*) FROM candidates WHERE job=jobs.id) prepared
                            FROM jobs ORDER BY rowid DESC"""
                        )
                    ]
                elif op == "candidates":
                    where = " WHERE job=?"
                    args = [job]
                    if p.get("status"):
                        where += " AND status=?"
                        args.append(p["status"])
                    result = {
                        "counts": dict(
                            db.execute(
                                "SELECT status,count(*) FROM candidates WHERE job=? GROUP BY status",
                                (job,),
                            )
                        ),
                        "reviewReasons": [
                            dict(r)
                            for r in db.execute(
                                """SELECT coalesce(nullif(reason,''),status) reason,count(*) count
                                FROM candidates WHERE job=? AND status IN ('Needs Review','Unsupported','Conflicting key')
                                GROUP BY 1 ORDER BY count DESC,reason""",
                                (job,),
                            )
                        ],
                        "items": [
                            dict(r, data=json.loads(r["data"]))
                            for r in db.execute(
                                "SELECT n,status,reason,data FROM candidates"
                                + where
                                + " ORDER BY n LIMIT ? OFFSET ?",
                                (*args, min(limit, 30), offset),
                            )
                        ],
                    }
                elif op == "collections":
                    result = [
                        dict(r)
                        for r in db.execute(
                            "SELECT c.*,count(m.id) count FROM collections c LEFT JOIN members m ON c.id=m.collection GROUP BY c.id ORDER BY c.rowid DESC"
                        )
                    ]
                elif op == "catalog":
                    result = catalog(
                        db,
                        offset,
                        limit,
                        p.get("term", "").strip(),
                        p.get("collection", ""),
                    )
                elif op == "ocr":
                    result = render_page(root, job, int(p.get("n", "0")), True)
                elif op == "page":
                    mime = "image/png"
                    result = render_page(root, job, int(p.get("n", "0")))
                elif op == "image":
                    row = db.execute(
                        "SELECT png FROM images WHERE hash=?", (p.get("id", ""),)
                    ).fetchone()
                    if not row:
                        raise ValueError("Image unavailable in this library.")
                    mime = "image/png"
                    result = row[0]
                else:
                    raise ValueError("Unknown library operation")
        else:
            size = int(h.headers.get("Content-Length", "-1"))
            if op == "upload":
                kind = p.get("kind")
                if (
                    kind not in ("pdf", "json")
                    or h.headers.get_content_type()
                    != {"pdf": "application/pdf", "json": "application/json"}[kind]
                ):
                    raise ValueError("Unsupported upload type")
                if (
                    not 0
                    < size
                    <= int(os.environ.get("SAT_IMPORT_MAX_MIB", "512")) * MIB
                ):
                    raise ValueError("File exceeds the configured upload limit")
                expected = int(p["expected"]) if p.get("expected") else None
                if expected is not None and not 0 < expected < 10000000:
                    raise ValueError("Invalid expected count")
                path, doc = save_upload(h, root, size)
                try:
                    with path.open("rb") as f:
                        head = f.read(4096)
                    if not (
                        head.startswith(b"%PDF-")
                        if kind == "pdf"
                        else head.removeprefix(b"\xef\xbb\xbf")
                        .lstrip()
                        .startswith(b"{")
                    ):
                        raise ValueError("File signature does not match its type")
                    job = uuid.uuid4().hex
                    defaults = {
                        k: p.get(k, "")[:200]
                        for k in ("section", "domain", "skill", "difficulty")
                    }
                    with LOCK, connection(root) as db:
                        os.replace(path, root / doc)
                        db.execute(
                            "INSERT INTO jobs(id,name,kind,doc,size,state,expected,defaults) VALUES (?,?,?,?,?,?,?,?)",
                            (
                                job,
                                p.get("name", "Document")[:240],
                                kind,
                                doc,
                                size,
                                "queued",
                                expected,
                                json.dumps(defaults),
                            ),
                        )
                    launch(root, job)
                    result = {"id": job}
                finally:
                    path.unlink(missing_ok=True)
            elif op == "image":
                if (
                    not 24 < size <= 8 * MIB
                    or h.headers.get_content_type() != "image/png"
                ):
                    raise ValueError("Choose a cropped PNG under 8 MiB")
                data = h.rfile.read(size)
                import struct

                if (
                    data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
                    or not all(0 < n <= 4096 for n in struct.unpack(">II", data[16:24]))
                    or data[-12:] != bytes.fromhex("0000000049454e44ae426082")
                ):
                    raise ValueError("Invalid PNG")
                digest = hashlib.sha256(data).hexdigest()
                with connection(root) as db:
                    db.execute(
                        "INSERT OR IGNORE INTO images VALUES (?,?)", (digest, data)
                    )
                result = {"image": digest}
            else:
                if (
                    not 0 < size <= 2 * MIB
                    or h.headers.get_content_type() != "application/json"
                ):
                    raise ValueError("Expected JSON")
                body = json.loads(h.rfile.read(size))
                with LOCK, connection(root) as db:
                    if op == "lookup":
                        keys = body["keys"]
                        if not isinstance(keys, list) or len(keys) > 500:
                            raise ValueError("Invalid question selection")
                        result = []
                        for id_, v in keys:
                            row = db.execute(
                                """SELECT r.data, j.kind FROM revisions r
                                   LEFT JOIN jobs j ON j.id=json_extract(r.data,'$.collection')
                                   WHERE r.id=? AND r.v=?""",
                                (id_, v),
                            ).fetchone()
                            if not row:
                                raise ValueError("Question version unavailable")
                            result.append(dict(json.loads(row["data"]), sourceKind=row["kind"]))
                    elif op == "confirm":
                        result = publish(db, job)
                    elif op == "cancel":
                        proc = ACTIVE.pop((root, job), None)
                        if proc and proc.poll() is None:
                            proc.kill()
                            proc.wait()
                        db.execute(
                            "UPDATE jobs SET state='paused',lease=NULL WHERE id=? AND state IN ('queued','running')",
                            (job,),
                        )
                        result = {}
                    elif op == "reparse":
                        new_id = uuid.uuid4().hex
                        if not db.execute(
                            """INSERT INTO jobs(id,name,kind,doc,size,state,expected,defaults)
                            SELECT ?,name,kind,doc,size,'queued',expected,defaults FROM jobs
                            WHERE id=? AND kind='pdf' AND state IN ('published','preview','failed')""",
                            (new_id, job),
                        ).rowcount:
                            raise ValueError("Choose a completed PDF source.")
                        db.commit()
                        launch(root, new_id)
                        result = {"id": new_id}
                    elif op == "resume":
                        if not db.execute(
                            "UPDATE jobs SET state='queued',error='' WHERE id=? AND state IN ('failed','paused')",
                            (job,),
                        ).rowcount:
                            raise ValueError("Job cannot resume")
                        db.commit()
                        launch(root, job)
                        result = {}
                    elif op == "edit":
                        j = db.execute(
                            "SELECT name,state,defaults FROM jobs WHERE id=?", (job,)
                        ).fetchone()
                        n = int(p["n"])
                        old = db.execute(
                            "SELECT data FROM candidates WHERE job=? AND n=?", (job, n)
                        ).fetchone()
                        if (
                            not j
                            or j["state"] not in ("preview", "published")
                            or not old
                        ):
                            raise ValueError("Candidate is unavailable")
                        if body.get("verified") is not True:
                            raise ValueError("Verify the source and key first")
                        q = body["question"]
                        original = json.loads(old[0])
                        for k in ("originalId", "sourcePages"):
                            if k in original:
                                q[k] = original[k]
                            else:
                                q.pop(k, None)
                        stage(
                            db,
                            job,
                            n,
                            q,
                            dict(json.loads(j["defaults"]), name=j["name"]),
                            verified=body.get("verified") is True,
                        )
                        result = {}
                    elif op == "toggle":
                        db.execute(
                            "UPDATE collections SET enabled=? WHERE id=?",
                            (int(body.get("enabled") is True), job),
                        )
                        result = {}
                    elif op == "remove":
                        j = db.execute(
                            "SELECT state,doc FROM jobs WHERE id=?", (job,)
                        ).fetchone()
                        if not j or j["state"] in ("queued", "running"):
                            raise ValueError("Pause the import first")
                        for table in (
                            "markers",
                            "page_errors",
                            "pages",
                            "candidates",
                            "staged_keys",
                            "jobs",
                            "members",
                            "collections",
                        ):
                            col = {
                                "jobs": "id",
                                "collections": "id",
                                "members": "collection",
                            }.get(table, "job")
                            db.execute(
                                "DELETE FROM " + table + " WHERE " + col + "=?", (job,)
                            )
                        db.commit()
                        if not db.execute(
                            "SELECT 1 FROM jobs WHERE doc=?", (j["doc"],)
                        ).fetchone():
                            (root / j["doc"]).unlink(missing_ok=True)
                        result = {}
                    else:
                        raise ValueError("Unknown library operation")
        payload = (
            json.dumps(result, ensure_ascii=False).encode()
            if mime == "application/json"
            else result
        )
        status = 200
    except (
        ValueError,
        KeyError,
        TypeError,
        IndexError,
        OSError,
        sqlite3.Error,
        subprocess.SubprocessError,
    ) as exc:
        payload = json.dumps({"error": str(exc)}).encode()
        mime = "application/json"
        status = 400
    h.send_response(status)
    h.send_header("Content-Type", mime)
    h.send_header("Content-Length", str(len(payload)))
    h.end_headers()
    h.wfile.write(payload)
