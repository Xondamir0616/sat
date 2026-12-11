"""Resumable extraction in an isolated subprocess. Stored checkpoints are committed page batches."""

import hashlib
import json
import os
import re
import sys
import time

from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from table_export import (
    LayoutError,
    unpack_header,
    source_images,
    stated_answer,
    reading_answer_continuations,
)
from bank_parser import parse, split_page, requires_layout_review
from bulk_store import connection, stage


def json_items(path):
    """Incremental JSON object parser; one question and a read buffer in memory."""

    def invalid_number(value):
        raise ValueError("Invalid JSON number " + value)

    decoder = json.JSONDecoder(parse_constant=invalid_number)
    with path.open(encoding="utf-8-sig") as f:
        buf = ""
        eof = False

        def more():
            nonlocal buf, eof
            part = f.read(65536)
            buf += part
            eof = not part
            if len(buf) > 2_100_000:
                raise ValueError("Oversize or invalid JSON item")

        def peek():
            nonlocal buf
            buf = buf.lstrip()
            while not buf and not eof:
                more()
                buf = buf.lstrip()
            return buf[:1]

        def take(c):
            nonlocal buf
            if peek() != c:
                raise ValueError("Expected JSON " + c)
            buf = buf[1:]

        def value():
            nonlocal buf
            peek()
            while True:
                try:
                    v, n = decoder.raw_decode(buf)
                    if n == len(buf) and not eof:
                        more()
                        continue
                    buf = buf[n:]
                    return v
                except json.JSONDecodeError:
                    if eof:
                        raise ValueError("Invalid or truncated JSON")
                    more()

        take("{")
        fields = set()
        version = None
        while peek() != "}":
            k = value()
            if not isinstance(k, str) or k in fields:
                raise ValueError("Invalid pack header")
            fields.add(k)
            take(":")
            if k == "questions":
                take("[")
                if peek() != "]":
                    while True:
                        item = value()
                        if not isinstance(item, dict):
                            raise ValueError("Expected a question object")
                        yield item
                        if peek() == "]":
                            break
                        take(",")
                take("]")
            elif k == "schemaVersion":
                version = value()
            else:
                value()
            if peek() == "}":
                break
            take(",")
            if peek() == "}":
                raise ValueError("Trailing comma in pack")
        take("}")
        if (
            peek()
            or (type(version) is not int or version != 1)
            or "questions" not in fields
        ):
            raise ValueError("Expected a version 1 JSON question pack")


def extract_page(page):
    txt = page.extract_text() or ""
    if len(txt) > 500000:
        raise ValueError("Page exceeds the extraction limit; original retained")
    stream = page.get_contents()
    visual = bool(
        stream
        and any(
            op in (b"Do", b"l", b"re", b"Ts", b"c", b"sh", b"INLINE IMAGE")
            for _, op in stream.operations
        )
    )
    if stream and not visual:
        fonts = {tuple(args) for args, op in stream.operations if op == b"Tf"}
        visual = len(fonts) > 1 or any(
            op == b"TJ"
            and any(isinstance(v, (float, int)) and abs(v) > 100 for v in args[0])
            for args, op in stream.operations
        )
    return txt, visual


def run(root, job, lease=None):
    with connection(root) as db:
        j = db.execute("SELECT * FROM jobs WHERE id=?", (job,)).fetchone()
        path = Path(root) / j["doc"]
        defaults = json.loads(j["defaults"])
        defaults["name"] = j["name"]

        def checkpoint(**fields):
            if (
                __name__ == "__main__"
                and len(sys.argv) > 3
                and os.getppid() != int(sys.argv[3])
            ):
                raise SystemExit(2)
            fields["heartbeat"] = time.time()
            updated = db.execute(
                "UPDATE jobs SET "
                + ",".join(k + "=?" for k in fields)
                + " WHERE id=? AND lease IS ?",
                (*fields.values(), job, lease),
            )
            if not updated.rowcount:
                raise SystemExit(2)
            db.commit()

        if j["kind"] == "json":
            n = 0
            for n, item in enumerate(json_items(path), 1):
                if n <= j["processed"]:
                    continue
                stage(db, job, n, item, defaults)
                if n % 64 == 0:
                    checkpoint(processed=n, found=n)
            if not n:
                raise ValueError("Empty question pack")
            checkpoint(processed=n, total=n, found=n, state="preview")
            return
        sys.path.insert(
            0, str(Path(__file__).resolve().parent / "vendor/pdf-reader.zip")
        )
        from pypdf import PdfReader
        from pypdf.errors import PdfReadError

        with path.open("rb") as source:
            reader = PdfReader(source)
            if reader.is_encrypted:
                raise ValueError("Encrypted PDF")
            total = len(reader.pages)
            checkpoint(total=total)
            found = j["found"]
            for i in range(j["processed"], total):
                try:
                    txt, visual = extract_page(reader.pages[i])
                except (
                    ValueError,
                    TypeError,
                    KeyError,
                    IndexError,
                    UnicodeError,
                    PdfReadError,
                ) as exc:
                    txt, visual = "", True
                    db.execute(
                        "INSERT OR REPLACE INTO page_errors VALUES (?,?,?)",
                        (job, i + 1, str(exc) or type(exc).__name__),
                    )
                db.execute(
                    "INSERT OR REPLACE INTO pages VALUES (?,?,?,?)",
                    (job, i + 1, txt, int(visual)),
                )
                for ix, (mark, _) in enumerate(split_page(txt)):
                    if mark:
                        marker = "id:" + mark[0] if mark[0] else f"number:{i}-{ix}"
                        found += db.execute(
                            "INSERT OR IGNORE INTO markers VALUES (?,?)", (job, marker)
                        ).rowcount
                if (i + 1) % 8 == 0 or i + 1 == total:
                    checkpoint(processed=i + 1, found=found)
        # Group fragments by explicit ID. Separate answer sheets may occur after all prompts.
        db.execute("DROP TABLE IF EXISTS temp.fragments")
        db.execute(
            "CREATE TEMP TABLE fragments(k TEXT COLLATE NOCASE,page INTEGER,seq INTEGER,raw TEXT,visual INTEGER,warning TEXT)"
        )
        db.execute("CREATE INDEX temp.fragment_id ON fragments(k)")
        current = None
        serial = 0
        has_source_key = False
        reading_continuations = reading_answer_continuations(db, job)
        for row in db.execute(
            "SELECT p.*,e.error FROM pages p LEFT JOIN page_errors e USING(job,n) WHERE p.job=? ORDER BY p.n",
            (job,),
        ):
            for marker, raw in split_page(row["text"]):
                warning = ""
                if marker:
                    has_source_key = False
                    current = (
                        "id:" + marker[0] if marker[0] else "number:" + str(serial)
                    )
                elif not raw.strip() and row["text"].strip():
                    continue
                elif not raw.strip() and not row["visual"] and not row["error"]:
                    continue
                elif not raw.strip():
                    current = current or "page:" + str(row["n"])
                    warning = f"Check page {row['n']} against the original: " + (
                        row["error"] or "image-only or empty page"
                    )
                elif not current or current.startswith("page:"):
                    current = "page:" + str(row["n"])
                    warning = "Unrecognized page boundary"
                elif (
                    re.search(
                        r"^\s*(?:correct answer|answer key|rationale|answer\s*:)",
                        raw,
                        re.I,
                    )
                    and row["n"] not in reading_continuations
                    and not (has_source_key and re.match(r"^\s*Rationale\b", raw, re.I))
                ):
                    current = "page:" + str(row["n"])
                    warning = "Answer page without a matching question ID"
                if re.search(r"(?im)^\s*Correct Answer\s*:\s*\S", raw):
                    has_source_key = True
                serial += 1
                db.execute(
                    "INSERT INTO fragments VALUES (?,?,?,?,?,?)",
                    (current, row["n"], serial, raw, row["visual"], warning),
                )
            if row["n"] % 32 == 0:
                checkpoint()
        n = 0
        for (k,) in db.execute("SELECT k FROM fragments GROUP BY k ORDER BY min(seq)"):
            n += 1
            parts = []
            pages = []
            warnings = []
            length = 0
            visual = False
            for f in db.execute("SELECT * FROM fragments WHERE k=? ORDER BY seq", (k,)):
                length += len(f["raw"])
                if length <= 150000:
                    parts.append(f["raw"])

                pages.append(f["page"])
                visual |= bool(f["visual"])
                if f["warning"]:
                    warnings.append(f["warning"])
            if length > 150000:
                parts.clear()
                warnings.append(
                    "Fragment exceeds the text limit. Review the original pages and enter the question."
                )
            raw, table = unpack_header("\n".join(parts))
            q, issues = parse(
                raw,
                k[3:] if k.startswith("id:") else "",
                sorted(set(pages)),
                reading_table=table and "Section: Reading and Writing\n" in raw,
            )
            # Text extraction cannot establish that superscripts, paired passages or underlines survived.
            reading_table = table and q["section"] == "Reading and Writing"
            if reading_table or requires_layout_review(q, defaults, visual):
                images = []
                if table and q["originalId"] and not warnings and not issues:
                    try:
                        rationale_key = None
                        if (
                            q["section"] == "Math"
                            and len(q["sourcePages"]) == 1
                            and not q.get("correctOptionId")
                            and not q.get("acceptedResponses")
                            and not re.search(
                                r"(?im)^\s*(?:Correct Answers?(?:\(s\))?|Accepted Responses|Answer)\s*:",
                                raw,
                            )
                        ):
                            rationale_key = stated_answer(
                                q["explanation"]["en"], q["type"]
                            )
                        images, reading = source_images(path, q, root, rationale_key)
                        if rationale_key is not None:
                            if q["type"] == "mcq":
                                q["correctOptionId"] = rationale_key
                            else:
                                q["acceptedResponses"] = [rationale_key]
                    except LayoutError as exc:
                        warnings.append(str(exc))
                if images:
                    for page_number, image in images:
                        digest = hashlib.sha256(image).hexdigest()
                        db.execute(
                            "INSERT OR IGNORE INTO images VALUES (?,?)", (digest, image)
                        )
                        q["assets"].append(
                            {
                                "image": digest,
                                "alt": f"Original question {q['originalId']} from page {page_number}",
                            }
                        )
                    q["stem"] = "Use the original question shown below."
                    q["passage"] = ""
                    if q["type"] == "mcq":
                        q["options"] = [
                            {
                                "id": letter,
                                "text": "Choice "
                                + letter
                                + " in the original question",
                            }
                            for letter in "ABCD"
                        ]
                    q.update(reading)
                elif not warnings:
                    warnings.append("Verify original notation, formatting and diagrams")
            if len(parts) > 1 and not q["originalId"]:
                warnings.append("Verify continuation without an original ID")
            stage(db, job, n, q, defaults, warnings + issues)
            if table or n % 64 == 0:
                checkpoint()
        checkpoint(found=n, state="preview")


if __name__ == "__main__":
    root, job = sys.argv[1:3]
    from worker_limits import limit_memory

    lease = sys.argv[4] if len(sys.argv) > 4 else None
    try:
        limit_memory()
        run(root, job, lease)
    except Exception as exc:
        with connection(root) as db:
            db.execute(
                "UPDATE jobs SET state='failed',error=? WHERE id=? AND lease IS ?",
                (str(exc) or type(exc).__name__, job, lease),
            )
        sys.exit(1)
