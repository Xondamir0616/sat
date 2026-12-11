"""Original synthetic fixtures for bulk import. No College Board materials are used."""

import hashlib
import json
import shutil
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from bulk_worker import run
from bulk_store import initialize, connection, publish, catalog, stage
from library_backup import copy_snapshot


def question(n):
    return dict(
        originalId="local-" + str(n),
        section="Math",
        domain="Algebra",
        skill="Linear functions",
        difficulty="easy",
        type="spr",
        stem=f"Add {n} and 1.",
        acceptedResponses=[str(n + 1)],
    )


def source(root, job, kind, content):
    if isinstance(content, bytes):
        path = root / (job + ".tmp")
        path.write_bytes(content)
    else:
        path = content
    with path.open("rb") as f:
        digest = hashlib.sha256()
        for chunk in iter(lambda: f.read(1048576), b""):
            digest.update(chunk)
    doc = digest.hexdigest()
    path.replace(root / doc)
    with connection(root) as db:
        db.execute(
            "INSERT INTO jobs(id,name,kind,doc,size,state,defaults) VALUES (?,?,?,?,?,?,?)",
            (job, job, kind, doc, (root / doc).stat().st_size, "running", "{}"),
        )


def synthetic_pdf(path, pages, padding=0):
    """Valid PDF with a basic font and uncompressed text. Optional unreferenced padding stream."""
    pages = list(pages)
    with path.open("wb") as f:
        f.write(b"%PDF-1.4\n")
        offsets = [0]

        def obj(data):
            offsets.append(f.tell())
            f.write(f"{len(offsets) - 1} 0 obj\n".encode() + data + b"\nendobj\n")

        obj(b"<< /Type /Catalog /Pages 2 0 R >>")
        obj(
            f"<< /Type /Pages /Count {len(pages)} /Kids [".encode()
            + b" ".join(f"{4 + i * 2} 0 R".encode() for i in range(len(pages)))
            + b"] >>"
        )
        obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
        for i, lines in enumerate(pages):
            obj(
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {5 + i * 2} 0 R >>".encode()
            )
            content = b"BT /F1 12 Tf 14 TL 24 750 Td\n"
            for line in lines:
                if line in ("[vector]", "[table]", "[formula]"):
                    continue
                escaped = (
                    line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                )
                content += b"(" + escaped.encode() + b") Tj T*\n"
            content += b"ET\n"
            if "[table]" in lines:
                content += b"180 330 80 40 re 180 350 m 260 350 l 220 330 m 220 370 l S\nBT /F1 10 Tf 185 355 Td (x) Tj 40 0 Td (y) Tj 0 -20 Td (4) Tj ET\n"
            if "[formula]" in lines:
                content += b"BT /F1 15 Tf 35 350 Td (x) Tj /F1 9 Tf 6 Ts (2) Tj 0 Ts ET 30 345 m 70 345 l S BT /F1 12 Tf 40 330 Td (3) Tj ET\n"
            if "[vector]" in lines:
                content += b"20 300 m 120 300 l 120 450 l S\n"
            obj(
                f"<< /Length {len(content)} >>\nstream\n".encode()
                + content
                + b"endstream"
            )
        if padding:
            offsets.append(f.tell())
            f.write(
                f"{len(offsets) - 1} 0 obj\n<< /Length {padding} >>\nstream\n".encode()
            )
            f.seek(padding, 1)
            f.write(b"\nendstream\nendobj\n")
        xref = f.tell()
        f.write(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
        for off in offsets[1:]:
            f.write(f"{off:010} 00000 n \n".encode())
        f.write(
            f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
        )


class BulkTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        initialize(self.root)

    def pack(self, id, qs):
        source(
            self.root,
            id,
            "json",
            json.dumps({"schemaVersion": 1, "questions": qs}).encode(),
        )
        run(self.root, id)

    def test_tabular_export_preserves_question_band_and_refuses_ambiguous_keys(self):
        from table_export import unpack_header
        from bank_parser import parse

        table = [
            "Assessment T est Domain Skill Difficulty",
            "SA T Math Algebra Linear equations in one",
            "variable",
            "Hard",
            "Question",
        ]
        raw = "\n".join(
            table
            + [
                "Solve the equation shown.",
                "Correct Answer: 17",
                "Rationale",
                "The expression simplifies.",
            ]
        )
        normalized, matched = unpack_header(raw)
        self.assertTrue(matched)
        q, issues = parse(normalized, "q17", [1])
        self.assertEqual(
            (q["section"], q["skill"], q["difficulty"], q["acceptedResponses"]),
            ("Math", "Linear equations in one variable", "Hard", ["17"]),
        )
        self.assertNotIn("Assessment", q["stem"])
        self.assertFalse(unpack_header(raw.replace("Algebra", "Unknown Domain"))[1])
        self.assertTrue(
            unpack_header(
                raw.replace(
                    "SA T Math Algebra Linear equations in one\nvariable",
                    "SAT Reading and Writing Craft and Structure Words in Context",
                )
            )[1]
        )
        path = self.root / "tabular.pdf"
        pages = [
            ["Question ID: q17"] + raw.splitlines(),
            ["Question ID: q18"] + raw.splitlines() + ["Correct Answer: 18"],
        ]
        synthetic_pdf(path, pages)
        source(self.root, "table", "pdf", path)
        run(self.root, "table")
        with connection(self.root) as db:
            rows = list(db.execute("SELECT status,data FROM candidates ORDER BY n"))
            self.assertEqual(rows[1]["status"], "Needs Review")
            if shutil.which("pdftoppm") and shutil.which("pdftotext"):
                self.assertEqual(rows[0]["status"], "New")
                q = json.loads(rows[0]["data"])
                png = db.execute(
                    "SELECT png FROM images WHERE hash=?", (q["assets"][0]["image"],)
                ).fetchone()[0]
                width, height = struct.unpack(">II", png[16:24])
                self.assertEqual(width, 1224)
                self.assertTrue(30 < height < 80)
                self.assertEqual(publish(db, "table"), {"New": 1})
            else:
                self.assertEqual(rows[0]["status"], "Needs Review")
                self.assertEqual(publish(db, "table"), {})
                self.assertFalse(db.execute("SELECT 1 FROM collections").fetchone())

    @unittest.skipUnless(
        shutil.which("pdftoppm") and shutil.which("pdftotext"), "Poppler required"
    )
    def test_export_answer_lists_choice_headings_and_continuation(self):
        head = [
            "Assessment Test Domain Skill Difficulty",
            "SAT Math Algebra Linear functions Medium",
            "Question",
        ]

        def start(id):
            return ["Question ID: " + id, *head]

        pages = [
            [
                *start("frac"),
                "Which slope fits the diagram?",
                "Correct Answer: .1764, .1765, 3/17",
                "Rationale",
                "Read the graph.",
            ],
            [
                *start("opts"),
                "Which expression fits?",
                "Answer",
                "A.",
                "one",
                "B.",
                "two",
                "C.",
                "three",
                "D.",
                "four",
                "Correct Answer: C",
                "Rationale",
                "Substitute three.",
            ],
            [*start("multi"), "Use the graph on this page.", "A. first", "B. second"],
            ["C. third", "D. fourth", "Correct Answer: A"],
            ["Rationale", "The first choice satisfies the given condition."],
            [
                *start("bad"),
                "What is the slope?",
                "Answer: 13",
                "Correct Answer: 9",
                "Rationale",
                "Check the equation.",
            ],
        ]
        path = self.root / "several.pdf"
        synthetic_pdf(path, pages)
        source(self.root, "check", "pdf", path)
        run(self.root, "check")
        with connection(self.root) as db:
            rows = [
                (r["status"], json.loads(r["data"]))
                for r in db.execute("SELECT * FROM candidates ORDER BY n")
            ]
            self.assertEqual(
                [s for s, q in rows], ["New", "New", "New", "Needs Review"]
            )
            self.assertEqual(
                rows[0][1]["acceptedResponses"], [".1764", ".1765", "3/17"]
            )
            self.assertEqual(rows[1][1]["correctOptionId"], "C")
            self.assertEqual(rows[2][1]["sourcePages"], [3, 4, 5])
            self.assertEqual(len(rows[2][1]["assets"]), 2)
            self.assertEqual(publish(db, "check"), {"New": 3})

    @unittest.skipUnless(
        shutil.which("pdftoppm") and shutil.which("pdftotext"), "Poppler required"
    )
    def test_explicit_rationale_key_and_crop(self):
        from table_export import stated_answer, question_bands, LayoutError
        from xml.etree import ElementTree

        header = [
            "Assessment Test Domain Skill Difficulty",
            "SAT Math Algebra Linear functions Medium",
            "Question",
        ]

        def page(name, solution, options=()):
            return [
                "Question ID: " + name,
                *header,
                "What value satisfies the model?",
                *options,
                "Rationale",
                solution,
            ]

        pages = [
            page("decimal", "The correct answer is 2.6. Substitute to check."),
            page(
                "choice",
                "Choice B is correct. Use the intercept.",
                ["A. one", "B. two", "C. three", "D. four"],
            ),
            page("ambiguous", "The correct answer is either 1 or 2."),
            page("blank", "The correct answer is ."),
            page("badkey", "The correct answer is 3.", ["Correct Answer:"]),
        ]
        path = self.root / "rationale.pdf"
        synthetic_pdf(path, pages)
        source(self.root, "rationale", "pdf", path)
        run(self.root, "rationale")
        with connection(self.root) as db:
            rows = list(db.execute("SELECT data,status FROM candidates ORDER BY n"))
            self.assertEqual(
                [r["status"] for r in rows],
                ["New", "New", "Needs Review", "Needs Review", "Needs Review"],
            )
            self.assertEqual(json.loads(rows[0]["data"])["acceptedResponses"], ["2.6"])
            self.assertEqual(json.loads(rows[1]["data"])["correctOptionId"], "B")

        # Simulate a different numeral in the layout reader and reject the crop.
        source_page = ElementTree.fromstring(
            '<page width="612" height="792">'
            + "".join(
                f'<line xMin="30" xMax="250" yMin="{i * 20}" yMax="{i * 20 + 10}"><word>{line}</word></line>'
                for i, line in enumerate(
                    [
                        "Question ID: decimal",
                        "Question",
                        "Solve.",
                        "Rationale",
                        "The correct answer is 26.",
                    ]
                )
            )
            + "</page>"
        )
        q = json.loads(rows[0]["data"])
        with self.assertRaisesRegex(LayoutError, "disagree"):
            question_bands([source_page], q, "2.6")
        self.assertEqual(question_bands([source_page], q, "26")[0], (1, 1224, 28, 80))
        self.assertIsNone(stated_answer("The correct answer is 1.2 or 1.3.", "spr"))
        self.assertIsNone(stated_answer("Choice A is incorrect.", "mcq"))

    @unittest.skipUnless(
        shutil.which("pdftoppm") and shutil.which("pdftotext"), "Poppler required"
    )
    def test_reading_panels_and_distinctive_answer_continuations(self):
        from table_export import reading_choices, LayoutError

        header = [
            "Assessment Test Domain Skill Difficulty",
            "SAT Reading and Writing Craft and Structure Cross-Text Connections Medium",
            "Question",
        ]

        def panel(id, passage):
            return [
                "Question ID: " + id,
                *header,
                "Text 1",
                passage,
                "Text 2",
                "C. terra is another species.",
                "Which claim do both authors support?",
                "Answer",
                "A. Shorter.",
                "B. Taller.",
                "C. Wider.",
                "D. Narrower.",
            ]

        def solution(letter, note):
            return [
                "Correct Answer: " + letter,
                "Rationale",
                f"Choice {letter} is the best answer. " + note,
            ]

        pages = [
            panel("botany", "Perennial orchids require shelter."),
            solution("B", "Perennial orchids grow taller."),
            panel("annual", "Wind bends bamboo.")
            + solution("A", "The authors agree on height."),
            panel("island", "Perennial orchids also grow here."),
            solution("A", "An unrelated volcano erupts."),
        ]
        # The two botanical prompts now share their terms. Use a distinct pair only for the first.
        pages[0][5] += " Strobiles protect seedlings."
        pages[1][-1] += " Strobiles shelter seedlings."
        pdf = self.root / "reading.pdf"
        synthetic_pdf(pdf, pages)
        source(self.root, "reading", "pdf", pdf)
        run(self.root, "reading")
        with connection(self.root) as db:
            rows = list(db.execute("select data,status from candidates order by n"))
            self.assertEqual(
                [r["status"] for r in rows],
                ["New", "New", "Needs Review", "Needs Review"],
            )
            q = json.loads(rows[0]["data"])
            self.assertEqual(q["sourcePages"], [1, 2])
            self.assertIn("Text 2", q["passage"])
            self.assertEqual(q["stem"], "Which claim do both authors support?")
            self.assertEqual(q["options"][-1], {"id": "D", "text": "Narrower."})
            self.assertTrue(q["assets"])
        raw = "\n".join(pages[0] + pages[1])
        self.assertEqual(reading_choices(raw, "other", "B"), {})
        self.assertEqual(
            reading_choices(raw.replace("D. Narrower.", "B. Narrower."), "botany", "B"),
            {},
        )
        with self.assertRaises(LayoutError):
            reading_choices(
                raw.replace("Choice B is the best", "Choice C is the best"),
                "botany",
                "B",
            )

    def test_category_ids_and_aliases(self):
        from bank_schema import CATEGORIES, TAXONOMY, canonical, validate

        self.assertEqual(len(CATEGORIES), 8)
        self.assertEqual(
            [
                sum(
                    len(d["skills"])
                    for d in CATEGORIES.values()
                    if d["section"] == section
                )
                for section in ("Math", "Reading and Writing")
            ],
            [19, 10],
        )
        for d in CATEGORIES.values():
            self.assertEqual(list(d["skills"].values()), TAXONOMY[d["label"]])
        q = canonical(
            dict(
                question(2),
                section="",
                domain="Problem-Solving & Data Analysis",
                skill="Probability and Conditional Probabilities",
            ),
            {},
        )
        self.assertEqual(
            q["categoryIds"]["skill"], "probability-and-conditional-probability"
        )
        self.assertFalse(validate(q))
        self.assertTrue(
            validate(canonical(dict(question(1), skill="Unrecognized"), {}))
        )

    def test_versions_conflicts_and_backup(self):
        q = question(1)
        self.pack("one", [q, q, dict(question(3), acceptedResponses=[])])
        with connection(self.root) as db:
            self.assertEqual(catalog(db, 0, 5), [])
            self.assertEqual(publish(db, "one"), {"New": 1, "Duplicate": 1})
        self.pack("two", [q, dict(q, acceptedResponses=["7"])])
        with connection(self.root) as db:
            self.assertEqual(
                db.execute(
                    "SELECT status FROM candidates WHERE job='two' AND n=2"
                ).fetchone()[0],
                "Conflicting key",
            )
            stage(db, "two", 2, dict(q, acceptedResponses=["7"]), {}, verified=True)
            db.commit()
            self.assertEqual(publish(db, "two")["Updated"], 1)
            self.assertEqual(catalog(db, 0, 5, "Add")[0]["version"], 2)
            self.assertEqual(catalog(db, 0, 5, "Add", "one")[0]["version"], 1)
            db.execute("UPDATE collections SET enabled=0 WHERE id='two'")
            self.assertEqual(catalog(db, 0, 5)[0]["version"], 1)
        backup = self.root / "snapshot"
        initialize(backup)
        copy_snapshot(self.root, backup, False)
        restored = self.root / "restored"
        initialize(restored)
        copy_snapshot(backup, restored, True)
        with connection(restored) as db:
            self.assertEqual(
                db.execute("SELECT count(*) FROM revisions").fetchone()[0], 2
            )
            self.assertEqual(len(catalog(db, 0, 5)), 1)

    def test_pdf_boundaries_separate_keys_and_visual_review(self):
        path = self.root / "test.pdf"
        synthetic_pdf(
            path,
            [
                [
                    "Question ID: prose1",
                    "Section: Reading and Writing",
                    "Domain: Craft and Structure",
                    "Skill: Words in Context",
                    "Difficulty: medium",
                    "Passage: A short note.",
                    "",
                    "Another paragraph.",
                    "Question: Which word fits?",
                    "A. calm",
                    "B. hot",
                ],
                [
                    "C. small",
                    "D. tall",
                    "Question ID: math1",
                    "Section: Math",
                    "Domain: Algebra",
                    "Skill: Linear functions",
                    "Difficulty: easy",
                    "Question: Read the graph of x squared.",
                    "[vector]",
                ],
                [
                    "Question ID: math1",
                    "Correct Answer: 4",
                    "Rationale: Count the units.",
                    "Question ID: prose1",
                    "Correct Answer: A",
                ],
            ],
        )
        source(self.root, "pdf", "pdf", path)
        run(self.root, "pdf")
        with connection(self.root) as db:
            rows = list(db.execute("SELECT data,status FROM candidates ORDER BY n"))
            self.assertEqual(len(rows), 2)
            prose = json.loads(rows[0][0])
            math = json.loads(rows[1][0])
            self.assertEqual(prose["sourcePages"], [1, 2, 3])
            self.assertEqual(prose["correctOptionId"], "A")
            self.assertEqual(prose["options"][-1]["text"], "tall")
            self.assertEqual(math["acceptedResponses"], ["4"])
            self.assertEqual(rows[1][1], "Needs Review")

    def test_paired_passages_table_and_private_cli_roundtrip(self):
        import subprocess
        import os
        import uuid
        from bank_parser import parse, requires_layout_review

        text = "Section: Reading and Writing\nDomain: Craft and Structure\nSkill: Cross-Text Connections\nDifficulty: hard\nPassage: Text 1\nA pause, here.\n\nText 2\nA second view.\nQuestion: Which claim fills ___ in Text 2?\nA. One\nB. Two\nC. Three\nD. Four\nCorrect Answer: D"
        q, issues = parse(text, "pair", [1])
        self.assertFalse(issues)
        self.assertIn("A pause, here.\n\nText 2", q["passage"])
        self.assertTrue(requires_layout_review(q, {}, False))
        q["stem"] = "Use the table to compare 2^3 and 2/3."
        self.assertTrue(requires_layout_review(q, {}, False))
        self.pack("backed", [question(21)])
        with connection(self.root) as db:
            publish(db, "backed")
        base = self.root / "private"
        base.mkdir()
        first, second = uuid.uuid4().hex, uuid.uuid4().hex
        initialize(base / first)
        copy_snapshot(self.root, base / first, False)
        env = {**os.environ, "SAT_LIBRARY_DIR": str(base)}
        for op, token in [("export", first), ("restore", second)]:
            subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "server/library_backup.py"),
                    op,
                    token,
                    str(self.root / "portable"),
                ],
                env=env,
                check=True,
                capture_output=True,
            )
        with connection(base / second) as db:
            self.assertEqual(len(catalog(db, 0, 10)), 1)

    def test_resume_json_checkpoint(self):
        qs = [question(i) for i in range(256)]
        source(
            self.root,
            "retry",
            "json",
            json.dumps({"schemaVersion": 1, "questions": qs}).encode(),
        )
        with connection(self.root) as db:
            for n, q in enumerate(qs[:64], 1):
                stage(db, "retry", n, q, {})
            db.execute("UPDATE jobs SET processed=64,found=64 WHERE id='retry'")
        run(self.root, "retry")
        with connection(self.root) as db:
            self.assertEqual(publish(db, "retry"), {"New": 256})


if __name__ == "__main__":
    unittest.main()
