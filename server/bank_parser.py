"""Labeled text-layer adapter. Physical pages and logical questions have separate boundaries."""

import re

MARKER = re.compile(
    r"^[ \t]*(?:(?:Question[ \t]+ID|ID)[ \t]*[:#]?[ \t]*([\w-]{2,80})(?:[ \t]+Answer)?"
    r"|Question[ \t]+(\d+)[ \t]*[.:]?)[ \t]*$",
    re.I | re.M,
)
FIELD = re.compile(
    r"^[ \t]*(Assessment|Section|Test Section|Domain|Skill|(?:Question )?Difficulty|Passage|"
    r"Question stem|Question|Correct Answer(?:\(s\)|s)?|Accepted Responses|Answer|Rationale|"
    r"Answer Explanation|Explanation)[ \t]*(?::[ \t]*(.*)|[ \t]*)$",
    re.I,
)
NAMES = {
    "test section": "section",
    "question difficulty": "difficulty",
    "question stem": "stem",
    "question": "stem",
    "answer explanation": "explanation",
    "rationale": "explanation",
    "answer": "key",
    "correct answer": "key",
    "correct answer(s)": "key",
    "correct answers": "key",
    "accepted responses": "key",
}
CHOICE = re.compile(r"^[ \t]*([A-D])[.)](?:[ \t]+|(?=$))", re.M)


def split_page(page):
    matches = list(MARKER.finditer(page))
    if not matches:
        return [(None, page)]
    blocks = [(None, page[: matches[0].start()])]
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(page)
        blocks.append(((m[1] or "", m[2] or ""), page[m.end() : end]))
    return blocks


def begins_choices(lines, start):
    # A bare option letter can itself be a key. Require the whole label
    # sequence and its following explicit answer in that ambiguous case.
    labels = []
    for line in lines[start:]:
        value = line.strip()
        if not value:
            continue
        if re.match(r"^Correct Answer\s*:", value, re.I):
            return labels == list("ABCD")
        if FIELD.match(value):
            return False
        if not labels and re.match(r"^(?:A[.)]|\(A\))(?:\s|$)", value):
            return True
        if value in list("ABCD"):
            labels.append(value)
        elif not labels:
            return False
    return False


def parse(raw, original, pages, reading_table=False):
    fields = {}
    blocks = []
    group = []
    active = None
    issues = []

    def finish():
        value = "\n".join(group).strip()
        if not active:
            if value:
                blocks.append(value)
        elif active in ("passage", "stem", "explanation"):
            if active in fields:
                issues.append("Repeated " + active + "; compare source fragments")
            fields[active] = "\n\n".join(filter(None, (fields.get(active), value)))
            if active == "stem" and value:
                blocks.append(value)
        elif value:
            if fields.get(active) and fields[active] != value:
                issues.append("Conflicting " + active)
            fields[active] = value
        group.clear()

    lines = raw.splitlines()
    for index, line in enumerate(lines):
        m = FIELD.match(line)
        if (
            reading_table
            and active == "explanation"
            and m
            and m[1] == "explanation"
            and m[2]
        ):
            # A wrapped sentence can begin "explanation: ... " inside the official rationale.
            group.append(line)
            continue
        if m:
            finish()
            name = m[1].lower()
            # A standalone "Answer" directly introducing the first option is
            # a list heading. A literal "Answer: A" remains an independent key.
            if name == "answer" and not m[2]:
                if begins_choices(lines, index + 1):
                    active = None
                    continue
            active = NAMES.get(name, name)
            if m[2]:
                group.append(m[2])
        elif (
            active
            and active not in ("stem", "passage", "explanation")
            and group
            and line.strip()
        ):
            finish()
            active = None
            group.append(line)
        elif line.strip() or group:
            group.append(line)
    finish()
    content = "\n".join(blocks).strip()
    opts = list(CHOICE.finditer(content))
    choices = [
        {
            "id": m[1],
            "text": content[
                m.end() : opts[i + 1].start() if i + 1 < len(opts) else len(content)
            ].strip(),
        }
        for i, m in enumerate(opts)
    ]
    prompt = content[: opts[0].start()].strip() if opts else content
    passage = fields.get("passage", "")
    if not passage and "\n\n" in prompt:
        passage, _, prompt = prompt.rpartition("\n\n")
    answer = fields.get("key", "")
    q = {
        k: fields.get(k, "")
        for k in ("assessment", "section", "domain", "skill", "difficulty")
    }
    q.update(
        originalId=original,
        sourcePages=pages,
        stem=prompt.strip(),
        passage=passage.strip(),
        explanation={"en": fields.get("explanation", "")},
        type="mcq" if choices or answer in list("ABCD") else "spr",
        assets=[],
    )
    if q["type"] == "mcq":
        q.update(options=choices, correctOptionId=answer)
    else:
        q["acceptedResponses"] = [
            v for v in re.split(r"\s*(?:,|;|\bor\b)\s*", answer.replace("−", "-")) if v
        ]
    if not original:
        issues.append("Verify question boundaries and key against the original")
    if re.search(
        r"(?:correct answer|answer key|rationale)\s*:", prompt + " " + passage, re.I
    ):
        issues.append("Possible answer in question text")
    return q, issues


def requires_layout_review(q, defaults, visual):
    text = "\n".join(
        [q["stem"], q["passage"], *(v["text"] for v in q.get("options", []))]
    )
    if visual or re.search(r"underlin|table|figure|graph|text [12]|\ufffd", text, re.I):
        return True
    section = q["section"] or defaults.get("section")
    if section == "Reading and Writing":
        return False
    # This narrow whitelist admits plain arithmetic prose. General math layout needs a source check.
    simple = r"(?:Find|Calculate|What is) \d+ (?:plus|minus|times|divided by) (?:\d+|one|two|three)[.?]?"
    return not (
        section == "Math"
        and q["type"] == "spr"
        and not q["passage"]
        and re.fullmatch(simple, q["stem"], re.I)
    )
