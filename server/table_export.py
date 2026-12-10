"""College Board export with a five-column summary and a single question/answer panel."""

import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from xml.etree import ElementTree

from bank_schema import TAXONOMY


def compact(value):
    # The PDF text layer can insert whitespace inside a word, e.g. "SA T".
    return re.sub(r"\s+", "", value).casefold()


HEADER = compact("Assessment Test Domain Skill Difficulty")
ROWS = {}
for index, (domain, skills) in enumerate(TAXONOMY.items()):
    section = "Math" if index >= 4 else "Reading and Writing"
    for skill in skills:
        for difficulty in ("Easy", "Medium", "Hard"):
            row = ("SAT", section, domain, skill, difficulty)
            ROWS[compact(" ".join(row))] = row


def unpack_header(raw):
    """Only normalize a complete known table. Never repair whitespace in question prose."""
    end = re.search(r"^[ \t]*Question[ \t]*:?[ \t]*$", raw, re.I | re.M)
    if not end:
        return raw, False
    prefix = compact(raw[: end.start()])
    if not prefix.startswith(HEADER):
        return raw, False
    row = ROWS.get(prefix[len(HEADER) :])
    if not row:
        return raw, False
    labels = ("Assessment", "Section", "Domain", "Skill", "Difficulty")
    fields = [f"{label}: {value}" for label, value in zip(labels, row)]
    return "\n".join(fields) + "\n" + raw[end.start() :], True


def prompt_bounds(page, question):
    """Return a horizontal band in PDF points only for an unambiguous single-panel page."""
    width, height = (float(page.attrib[k]) for k in ("width", "height"))
    if not (0 < width <= 2000 and 0 < height <= 2400):
        return
    lines = []
    for line in page.findall(".//{*}line"):
        words = [w.text or "" for w in line.findall("{*}word")]
        lines.append(
            (
                " ".join(words).strip(),
                *(float(line.attrib[k]) for k in ("xMin", "yMin", "yMax")),
            )
        )

    def matches(pattern):
        return [line for line in lines if re.fullmatch(pattern, line[0], re.I)]

    ids = matches(r"Question\s+ID\s*:.*")
    starts = matches(r"Question\s*:?")
    ends = matches(r"Correct\s+Answer\s*:.*")
    explanations = matches(r"Rationale\s*:?")
    if any(len(group) != 1 for group in (ids, starts, ends, explanations)):
        return
    if compact(ids[0][0]) != "questionid:" + compact(question["originalId"]):
        return
    start, end = starts[0], ends[0]
    if not (ids[0][3] < start[2] < start[3] < end[2] < end[3] < explanations[0][2]):
        return
    if abs(start[1] - end[1]) > 5:
        return
    key = end[0].split(":", 1)[1].strip()
    if question["type"] == "mcq":
        if key != question.get("correctOptionId"):
            return
    elif question.get("acceptedResponses") != [key]:
        return
    top, bottom = start[2] - 2, end[2] - 2
    if bottom - top < 14 or not (0 < top < bottom < height):
        return
    body = [
        line for line in lines if line != start and line[3] > top and line[2] < bottom
    ]
    if not body or any(
        line[2] < top
        or line[3] > bottom
        or re.search(r"\b(?:correct answer|rationale|answer key)\b", line[0], re.I)
        for line in body
    ):
        return
    if question["type"] == "mcq":
        choices = [
            m[1]
            for line in sorted(body, key=lambda l: (l[2], l[1]))
            if (m := re.match(r"^([A-D])[.)](?:\s|$)", line[0]))
        ]
        if choices != list("ABCD"):
            return
    scale = 2  # 144 dpi, same page box for pdftotext and pdftoppm
    y = math.ceil(top * scale)
    return math.floor(width * scale), y, math.floor(bottom * scale) - y


def source_image(path, page_number, question, root):
    if not shutil.which("pdftotext") or not shutil.which("pdftoppm"):
        return None
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        tmp = Path(tmp)
        flags = ["-f", str(page_number), "-l", str(page_number)]
        try:
            subprocess.run(
                ["pdftotext", *flags, "-bbox-layout", str(path), str(tmp / "layout")],
                check=True,
                timeout=12,
                stderr=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
            )
            if (tmp / "layout").stat().st_size > 1_000_000:
                return None
            pages = ElementTree.parse(tmp / "layout").findall(".//{*}page")
            bounds = prompt_bounds(pages[0], question) if len(pages) == 1 else None
            if not bounds:
                return None
            width, y, height = bounds
            subprocess.run(
                [
                    "pdftoppm",
                    *flags,
                    "-r",
                    "144",
                    "-x",
                    "0",
                    "-y",
                    str(y),
                    "-W",
                    str(width),
                    "-H",
                    str(height),
                    "-png",
                    "-singlefile",
                    str(path),
                    str(tmp / "prompt"),
                ],
                check=True,
                timeout=15,
                stderr=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
            )
            image = tmp / "prompt.png"
            if image.stat().st_size <= 8 * 1024 * 1024:
                return image.read_bytes()
        except (
            OSError,
            ValueError,
            KeyError,
            ElementTree.ParseError,
            subprocess.SubprocessError,
        ):
            return None
