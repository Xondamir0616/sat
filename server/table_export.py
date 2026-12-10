"""College Board export with a five-column summary and a single question/answer panel."""

from dataclasses import dataclass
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


class LayoutError(ValueError):
    """Review reason safe to display with a candidate."""


def answer_values(value):
    value = value.strip().replace("−", "-")
    if re.fullmatch("[A-D]", value):
        return (value,)
    parts = re.split(r"\s*(?:,|;|\bor\b)\s*", value)
    if any(
        not re.fullmatch(r"-?(?:\d+/[1-9]\d*|\d+(?:\.\d*)?|\.\d+)", p) or len(p) > 24
        for p in parts
    ):
        raise LayoutError("Unrecognized explicit answer format")
    return tuple(dict.fromkeys(parts))


def lines_on_page(page, n):
    """Recover same-baseline runs even when Poppler separates the label and its value."""
    lines = []
    for node in page.findall(".//{*}line"):
        words = node.findall("{*}word")
        if not words:
            continue
        lines.append(
            Line(
                n,
                float(node.attrib["xMin"]),
                float(node.attrib["yMin"]),
                float(node.attrib["xMax"]),
                float(node.attrib["yMax"]),
                " ".join(w.text or "" for w in words).strip(),
            )
        )
    return sorted(lines, key=lambda line: (line.top, line.left))


def after_label(line, lines, label):
    """Append nearby fragments on this row in reading order."""
    pieces = [line.text[label.end() :]]
    right = line.right
    for other in sorted(lines, key=lambda l: l.left):
        if other.page != line.page or other.left < right - 0.5 or other is line:
            continue
        if abs(other.bottom - line.bottom) > 2 or other.left - right > 18:
            continue
        pieces.append(other.text)
        right = other.right
    return " ".join(pieces).strip()


def stated_answer(text, kind):
    """Read only a complete, explicit first sentence in the source rationale."""
    pattern = (
        r"Choice ([A-D]) is correct"
        if kind == "mcq"
        else r"The correct answer is ([-−]?(?:\d+/[1-9]\d*|\d+(?:\.\d+)?|\.\d+))"
    )
    match = re.match(pattern + r"\.(?=\s|$)", text.strip())
    return match[1].replace("−", "-") if match and len(match[1]) <= 24 else None


def question_bands(pages, question, rationale_key=None):
    numbers = question["sourcePages"]
    dims = [(float(p.attrib["width"]), float(p.attrib["height"])) for p in pages]
    if any(not (0 < w <= 2000 and 0 < h <= 2400) for w, h in dims):
        raise LayoutError("Unsupported source page size")
    lines = [line for page, n in zip(pages, numbers) for line in lines_on_page(page, n)]
    ids = []
    starts = []
    keys = []
    stops = []
    rationales = []
    for l in lines:
        ident = re.match(r"^(?:Question\s+)?ID\s*:\s*", l.text, re.I)
        if ident:
            value = after_label(l, lines, ident)
            match = re.fullmatch(r"([\w-]+)(?:\s+(Answer))?", value, re.I)
            if not match or match[1].casefold() != question["originalId"].casefold():
                raise LayoutError(
                    "Source pages contain another or unreadable question ID"
                )
            ids.append(l)
            if match[2]:
                stops.append(l)
        elif re.fullmatch(r"Question\s*:?", l.text, re.I):
            starts.append(l)
        elif label := re.match(r"^Correct\s+Answer\s*:\s*", l.text, re.I):
            key_text = after_label(l, lines, label)
            if not key_text:
                below = [
                    other
                    for other in lines
                    if other.page == l.page
                    and other.top >= l.bottom
                    and other.top - l.bottom <= 18
                    and abs(other.left - l.left) < 6
                ]
                if not below:
                    raise LayoutError("Explicit key has no readable value")
                key_text = below[0].text
            keys.append((l, answer_values(key_text)))
        elif re.fullmatch(r"Rationale\s*:?", l.text, re.I):
            rationales.append(l)
    if rationale_key is not None:
        if keys or len(rationales) != 1 or len(pages) != 1:
            raise LayoutError("Cannot isolate the rationale on one question page")
        heading = rationales[0]
        following = [line.text for line in lines if line.top >= heading.bottom]
        if stated_answer(" ".join(following), question["type"]) != rationale_key:
            raise LayoutError("Text and layout rationale answers disagree")
        keys = [(heading, (rationale_key,))]
    if not ids or len(starts) != 1 or len(keys) != 1:
        raise LayoutError("Cannot locate a unique question heading and explicit key")
    start = starts[0]
    end, values = keys[0]
    if (
        not (ids[0].position < start.position < end.position)
        or start.page != numbers[0]
    ):
        raise LayoutError("Question and answer headings are out of sequence")
    if any(l is not end and l.position <= end.position for l in rationales):
        raise LayoutError("Explanation precedes the explicit answer")
    expected = (
        (question["correctOptionId"],)
        if question["type"] == "mcq"
        else question["acceptedResponses"]
    )
    if rationale_key is None and set(expected) != set(values):
        raise LayoutError("Text and layout answer keys disagree")
    stop = min([end, *stops], key=lambda l: l.position)
    if stop.position <= start.position:
        raise LayoutError("Cannot separate the question and solution")
    bands = []
    labels = []
    has_text = False
    for n, (width, height) in zip(numbers, dims):
        if n > stop.page:
            break
        top = max(0, start.top - 6) if n == start.page else 0
        end_height = stop.bottom - stop.top
        bottom = stop.top - max(5, end_height * 0.6) if n == stop.page else height
        visible = [
            l
            for l in lines
            if l.page == n and start.position < l.position < stop.position
        ]
        has_text |= bool(visible)
        if any(
            re.search(
                r"\b(?:correct answer|rationale|answer key)\b|^Answer\s*:\s*\S",
                l.text,
                re.I,
            )
            for l in visible
        ):
            raise LayoutError("Possible solution inside the question area")
        # With tightly spaced lines, reduce the margin only as far as the last question glyph.
        if n == stop.page and visible:
            last = max(l.bottom for l in visible)
            if last > stop.top - 0.5:
                raise LayoutError("Question and answer overlap on the source page")
            bottom = max(bottom, last)
        if bottom - top < 12 or not 0 <= top < bottom <= height:
            raise LayoutError("Question crop is too small or outside the page")
        for l in visible:
            m = re.match(r"^\(?([A-D])(?:[.)](?=\s|$)|\s*$)", l.text)
            if m:
                labels.append(m[1])
        scale = 2
        y = math.ceil(top * scale)
        bands.append((n, math.floor(width * scale), y, math.floor(bottom * scale) - y))
    if question["type"] == "mcq" and labels != list("ABCD"):
        raise LayoutError(
            "Cannot verify four ordered choice labels in the source image"
        )
    if not has_text or not bands:
        raise LayoutError("No readable question area before the answer")
    return bands


@dataclass(frozen=True)
class Line:
    page: int
    left: float
    top: float
    right: float
    bottom: float
    text: str

    @property
    def position(self):
        return self.page, self.top, self.left


def source_images(path, question, root, rationale_key=None):
    numbers = question["sourcePages"]
    if (
        not numbers
        or len(numbers) > 8
        or numbers != list(range(numbers[0], numbers[-1] + 1))
    ):
        raise LayoutError("Check nonconsecutive or long page runs")
    if not shutil.which("pdftotext") or not shutil.which("pdftoppm"):
        raise LayoutError("Install Poppler to preserve the original question layout")
    with tempfile.TemporaryDirectory(dir=root) as folder:
        tmp = Path(folder)
        try:
            layout = tmp / "layout"
            subprocess.run(
                [
                    "pdftotext",
                    "-f",
                    str(numbers[0]),
                    "-l",
                    str(numbers[-1]),
                    "-bbox-layout",
                    str(path),
                    str(layout),
                ],
                check=True,
                timeout=20,
                stderr=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
            )
            if layout.stat().st_size > len(numbers) * 1_000_000:
                raise LayoutError("Source layout exceeds the review limit")
            pages = ElementTree.parse(layout).findall(".//{*}page")
            if len(pages) != len(numbers):
                raise LayoutError("Incomplete page layout")
            images = []
            for n, width, y, height in question_bands(pages, question, rationale_key):
                subprocess.run(
                    [
                        "pdftoppm",
                        "-f",
                        str(n),
                        "-l",
                        str(n),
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
                if image.stat().st_size > 8 * 1024 * 1024:
                    raise LayoutError("Question image exceeds the review limit")
                images.append((n, image.read_bytes()))
            return images
        except LayoutError:
            raise
        except (
            OSError,
            ValueError,
            KeyError,
            ElementTree.ParseError,
            subprocess.SubprocessError,
        ) as exc:
            raise LayoutError("Could not read or render the source layout") from exc
