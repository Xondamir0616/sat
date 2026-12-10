"""Private SQLite catalog. Staging, immutable revisions and collection membership are distinct."""

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from bank_schema import canonical, identities, validate

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,name TEXT,kind TEXT,doc TEXT,size INTEGER,state TEXT,
 expected INTEGER,defaults TEXT,total INTEGER DEFAULT 0,processed INTEGER DEFAULT 0,found INTEGER DEFAULT 0,error TEXT DEFAULT '',heartbeat REAL DEFAULT 0,lease TEXT);
CREATE TABLE IF NOT EXISTS markers(job TEXT,marker TEXT COLLATE NOCASE,PRIMARY KEY(job,marker));
CREATE TABLE IF NOT EXISTS page_errors(job TEXT,n INTEGER,error TEXT,PRIMARY KEY(job,n));
CREATE TABLE IF NOT EXISTS pages(job TEXT,n INTEGER,text TEXT,visual INTEGER,PRIMARY KEY(job,n));
CREATE TABLE IF NOT EXISTS candidates(job TEXT,n INTEGER,data TEXT,status TEXT,reason TEXT,PRIMARY KEY(job,n));
CREATE TABLE IF NOT EXISTS staged_keys(job TEXT,n INTEGER,id TEXT,body TEXT,answer TEXT,signature TEXT,linked TEXT,PRIMARY KEY(job,n));
CREATE INDEX IF NOT EXISTS staged_by_id ON staged_keys(job,id);
CREATE INDEX IF NOT EXISTS staged_by_body ON staged_keys(job,body);
CREATE INDEX IF NOT EXISTS candidates_status ON candidates(job,status,n);
CREATE TABLE IF NOT EXISTS revisions(id TEXT,v INTEGER,body TEXT,answer TEXT,signature TEXT,data TEXT,PRIMARY KEY(id,v));
CREATE INDEX IF NOT EXISTS by_body ON revisions(body);
CREATE TABLE IF NOT EXISTS collections(id TEXT PRIMARY KEY,name TEXT,enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS members(collection TEXT,id TEXT,v INTEGER,PRIMARY KEY(collection,id));
CREATE INDEX IF NOT EXISTS member_question ON members(id,v);
CREATE TABLE IF NOT EXISTS images(hash TEXT PRIMARY KEY,png BLOB);
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(id UNINDEXED,v UNINDEXED,content);
"""


@contextmanager
def connection(root):
    db = sqlite3.connect(str(Path(root) / "library.sqlite"), timeout=30)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize(root):
    Path(root).mkdir(mode=0o700, parents=True, exist_ok=True)
    with connection(root) as db:
        db.executescript(SCHEMA)


def classify(db, q, linked=None):
    id_, body, answer, signature = identities(q)
    id_ = linked or id_
    prev = db.execute(
        "SELECT * FROM revisions WHERE id=? ORDER BY v DESC LIMIT 1", (id_,)
    ).fetchone()
    if not prev:
        prev = db.execute(
            "SELECT * FROM revisions WHERE body=? ORDER BY v DESC LIMIT 1", (body,)
        ).fetchone()
    if not prev:
        return "New", id_, 1
    exact = db.execute(
        "SELECT v,json_extract(data,'$.provenance.reviewStatus') reviewed FROM revisions WHERE id=? AND signature=? ORDER BY v DESC LIMIT 1",
        (prev["id"], signature),
    ).fetchone()
    if exact:
        if (
            q["provenance"]["reviewStatus"] == "reviewed"
            and exact["reviewed"] == "draft"
        ):
            if prev["answer"] != answer:
                return "Conflicting key", prev["id"], prev["v"] + 1
            return "Updated", prev["id"], prev["v"] + 1
        return "Duplicate", prev["id"], exact[0]
    if prev["answer"] != answer:
        return "Conflicting key", prev["id"], prev["v"] + 1
    return "Updated", prev["id"], prev["v"] + 1


def stage(db, job, n, item, defaults, warnings=(), verified=False):
    q = canonical(item, defaults)
    if verified:
        q["provenance"]["reviewStatus"] = "reviewed"
    reasons = list(warnings) + validate(q)
    if len(json.dumps(q)) > 2_000_000:
        raise ValueError("Question exceeds 2 MB. Split the source at this item.")
    for a in q["assets"] if isinstance(q["assets"], list) else []:
        if (
            isinstance(a, dict)
            and not db.execute(
                "SELECT 1 FROM images WHERE hash=?", (str(a.get("image", "")),)
            ).fetchone()
        ):
            reasons.append("Unknown image")
    status = "Needs Review"
    if reasons and "Unsupported question type" in reasons:
        status = "Unsupported"
    if not reasons:
        identity, body, answer, signature = identities(q)
        previous = db.execute(
            "SELECT linked FROM staged_keys WHERE job=? AND n=?", (job, n)
        ).fetchone()
        linked = previous[0] if previous else None
        status = classify(db, q, linked)[0]
        prior = db.execute(
            "SELECT n,answer,signature FROM staged_keys WHERE job=? AND n<>? AND (id=? OR body=?) ORDER BY n LIMIT 1",
            (job, n, identity, body),
        ).fetchone()
        if prior and not verified:
            if prior["answer"] != answer:
                status = "Conflicting key"
                db.execute(
                    "UPDATE candidates SET status='Conflicting key' WHERE job=? AND n=? AND status IN ('New','Duplicate','Updated')",
                    (job, prior["n"]),
                )
            elif status == "New":
                status = "Duplicate" if prior["signature"] == signature else "Updated"
        if verified and status == "Conflicting key":
            status = "Verified change"
        db.execute(
            "INSERT OR REPLACE INTO staged_keys VALUES (?,?,?,?,?,?,?)",
            (job, n, identity, body, answer, signature, linked),
        )
    db.execute(
        "INSERT OR REPLACE INTO candidates VALUES (?,?,?,?,?)",
        (job, n, json.dumps(q, ensure_ascii=False), status, "; ".join(reasons)),
    )


def publish(db, job):
    db.execute("BEGIN IMMEDIATE")
    j = db.execute("SELECT * FROM jobs WHERE id=?", (job,)).fetchone()
    if not j or j["state"] not in ("preview", "published"):
        raise ValueError("Wait for the preview.")
    counts = {}
    collection_ready = False
    for row in db.execute(
        "SELECT n,data,status FROM candidates WHERE job=? AND status IN ('New','Updated','Duplicate','Verified change') ORDER BY n",
        (job,),
    ):
        q = json.loads(row["data"])
        link = db.execute(
            "SELECT linked FROM staged_keys WHERE job=? AND n=?", (job, row["n"])
        ).fetchone()
        status, id_, version = classify(db, q, link[0] if link else None)
        if status == "Conflicting key" and row["status"] == "Verified change":
            status = "Updated"
        counts[status] = counts.get(status, 0) + 1
        if status != "Conflicting key":
            if not collection_ready:
                collection_ready = True
                db.execute(
                    "INSERT OR IGNORE INTO collections(id,name) VALUES (?,?)",
                    (job, j["name"]),
                )
            if status != "Duplicate":
                _, body, answer, sig = identities(q)
                q.update(id=id_, version=version, collection=job)
                db.execute(
                    "INSERT INTO revisions VALUES (?,?,?,?,?,?)",
                    (
                        id_,
                        version,
                        body,
                        answer,
                        sig,
                        json.dumps(q, ensure_ascii=False),
                    ),
                )
                db.execute(
                    "INSERT INTO search VALUES (?,?,?)",
                    (
                        id_,
                        version,
                        " ".join(
                            [
                                q["stem"],
                                q["passage"],
                                q["skill"],
                                q.get("originalId") or "",
                            ]
                        ),
                    ),
                )
            db.execute(
                "UPDATE staged_keys SET linked=? WHERE job=? AND n=?",
                (id_, job, row["n"]),
            )
            db.execute(
                "INSERT INTO members VALUES (?,?,?) ON CONFLICT(collection,id) DO UPDATE SET v=max(v,excluded.v)",
                (job, id_, version),
            )
        db.execute(
            "UPDATE candidates SET status=? WHERE job=? AND n=?",
            (
                status if status == "Conflicting key" else "Added (" + status + ")",
                job,
                row["n"],
            ),
        )
    if db.execute(
        "SELECT 1 FROM members WHERE collection=? LIMIT 1", (job,)
    ).fetchone():
        db.execute("UPDATE jobs SET state='published' WHERE id=?", (job,))
    return counts


def catalog(db, offset, limit, term="", collection=""):
    # Read compact metadata using JSON extraction; bodies are fetched only for selected revisions.
    extra = ""
    args = []
    if term:
        tokens = ['"' + w.replace('"', '""') + '"' for w in term.split()[:16]]
        extra = " AND (r.id,r.v) IN (SELECT id,v FROM search WHERE search MATCH ?)"
        args = [" AND ".join(tokens)]
    sql = (
        """WITH active AS (SELECT m.id,max(m.v) v FROM members m JOIN collections c ON m.collection=c.id WHERE c.enabled=1 AND (?='' OR c.id=?) GROUP BY m.id)
    SELECT r.id,r.v version,json_extract(data,'$.originalId') originalId,json_extract(data,'$.section') section,json_extract(data,'$.domain') domain,json_extract(data,'$.skill') skill,
    json_extract(data,'$.difficulty') difficulty,json_extract(data,'$.provenance') provenance,
    (SELECT json_group_array(m.collection) FROM members m JOIN collections c ON c.id=m.collection WHERE m.id=r.id AND c.enabled=1) sources
    FROM active JOIN revisions r USING(id,v) WHERE 1=1"""
        + extra
        + " ORDER BY r.id LIMIT ? OFFSET ?"
    )
    rows = []
    for r in db.execute(sql, (collection, collection, *args, limit, offset)):
        q = dict(r)
        q["provenance"] = json.loads(q["provenance"])
        q["sources"] = json.loads(q["sources"])
        q["bulk"] = True
        rows.append(q)
    return rows
