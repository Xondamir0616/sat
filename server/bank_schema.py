"""Question normalization for the local bulk library. Never infer a missing answer."""

import hashlib
import json
import re
import unicodedata
from pathlib import Path
from fractions import Fraction

ROOT = Path(__file__).resolve().parents[1]
TAXONOMY = json.loads((ROOT / "web/data/taxonomy.json").read_text())
SECTIONS = ("Reading and Writing", "Math")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")


CATEGORIES = json.loads((ROOT / "web/data/category-ids.json").read_text())
DOMAIN_IDS = {key: value["label"] for key, value in CATEGORIES.items()}
DOMAIN_LOOKUP = {slug(label): key for key, label in DOMAIN_IDS.items()}
SKILLS = {
    key: (domain["label"], label)
    for domain in CATEGORIES.values()
    for key, label in domain["skills"].items()
}
ALIASES = {
    "command-of-evidence-textual": "command-of-evidence",
    "command-of-evidence-quantitative": "command-of-evidence",
    "probability-and-conditional-probabilities": "probability-and-conditional-probability",
    "one-variable-data-distributions-and-measures-of-center-spread": "one-variable-data-distributions-and-measures-of-center-and-spread",
    "inference-from-sample-statistics-and-margins-of-error": "inference-from-sample-statistics-and-margin-of-error",
}


def digest(value):
    return hashlib.sha256(
        json.dumps(
            value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode()
    ).hexdigest()


def normalize(text):
    # NFC preserves superscripts, unlike compatibility normalization.
    return " ".join(unicodedata.normalize("NFC", text).split())


def text(value):
    return value.strip() if isinstance(value, str) else ""


def canonical(q, defaults):
    allowed = (
        "id",
        "originalId",
        "assessment",
        "section",
        "domain",
        "skill",
        "difficulty",
        "passage",
        "stem",
        "assets",
        "explanation",
        "hints",
        "distractorExplanations",
        "sourcePages",
        "type",
        "options",
        "acceptedResponses",
        "correctOptionId",
    )
    q = {key: q[key] for key in allowed if key in q}
    for field in ("section", "domain", "skill", "difficulty"):
        q[field] = text(q.get(field)) or text(defaults.get(field))
    if slug(q["section"]) in ("reading-writing", "reading-and-writing", "rw", "r-w"):
        q["section"] = SECTIONS[0]
    if slug(q["section"]) == "math":
        q["section"] = "Math"
    skill_label = slug(q["skill"])
    skill_id = ALIASES.get(skill_label, skill_label)
    d, skill = SKILLS.get(skill_id, ("", q["skill"]))
    q["skill"] = skill
    domain_id = slug(q["domain"].replace("&", "and"))
    q["domain"] = DOMAIN_IDS.get(domain_id, q["domain"]) if q["domain"] else d
    if q["domain"] in TAXONOMY and not q["section"]:
        q["section"] = SECTIONS[int(list(TAXONOMY).index(q["domain"]) >= 4)]
    q["categoryIds"] = {
        "domain": DOMAIN_LOOKUP.get(slug(q["domain"])),
        "skill": skill_id if skill_id in SKILLS else None,
    }
    q["difficulty"] = q["difficulty"].lower()
    q["passage"] = text(q.get("passage"))
    q["stem"] = text(q.get("stem"))
    if q.get("type") == "spr":
        for field in ("correctOptionId", "options", "distractorExplanations"):
            q.pop(field, None)
    elif q.get("type") == "mcq":
        q.pop("acceptedResponses", None)
    q["tags"] = []  # incoming collections are for learning
    q.setdefault("assets", [])
    q.setdefault("hints", [])
    q.setdefault("explanation", {})
    q["provenance"] = {
        "kind": "local import",
        "author": defaults.get("name", "Personal collection"),
        "license": "Private study",
        "reviewStatus": "draft",
    }
    raw_id = text(q.get("originalId") or q.get("id"))
    q["originalId"] = raw_id
    q.pop("id", None)
    return q


def validate(q):
    issues = []
    section = q["section"]
    domain = q["domain"]
    if (
        domain not in TAXONOMY
        or q["skill"] not in TAXONOMY.get(domain, [])
        or section != SECTIONS[int(domain in list(TAXONOMY)[4:])]
    ):
        issues.append("Unknown or inconsistent section, domain or skill")
    if q["difficulty"] not in ("easy", "medium", "hard"):
        issues.append("Unknown difficulty")
    if len(q["stem"]) > 6000 or len(q["passage"]) > 12000:
        issues.append("Verify and split overlong question text")
    if not q["stem"]:
        issues.append("Missing question")
    if not isinstance(q["explanation"], dict) or any(
        not isinstance(v, str) for v in q["explanation"].values()
    ):
        issues.append("Invalid explanation")
    if "distractorExplanations" in q and (
        not isinstance(q["distractorExplanations"], dict)
        or any(
            k not in list("ABCD") or not text(v)
            for k, v in q["distractorExplanations"].items()
        )
    ):
        issues.append("Invalid distractor explanation")
    if not isinstance(q.get("sourcePages", []), list) or not all(
        type(v) is int and v > 0 for v in q.get("sourcePages", [])
    ):
        issues.append("Invalid source page references")
    if not isinstance(q["hints"], list) or not all(
        text(h) and len(h) <= 6000 for h in q["hints"]
    ):
        issues.append("Invalid hints")
    if not isinstance(q["assets"], list) or any(
        not isinstance(a, dict)
        or not re.fullmatch("[a-f0-9]{64}", str(a.get("image", "")))
        or not text(a.get("alt"))
        for a in q["assets"]
    ):
        issues.append("Unsupported asset")
    if q.get("type") == "mcq":
        opts = q.get("options")
        if (
            not isinstance(opts, list)
            or len(opts) != 4
            or any(
                not isinstance(o, dict)
                or o.get("id") != k
                or not text(o.get("text"))
                or len(o["text"]) > 6000
                for o, k in zip(opts or [], "ABCD")
            )
        ):
            issues.append("Expected four distinct labeled choices")
        elif len({normalize(o["text"]) for o in opts}) != 4:
            issues.append("Repeated choices")
        if q.get("correctOptionId") not in list("ABCD"):
            issues.append("Missing or invalid answer key")
    elif q.get("type") == "spr" and section == "Math":
        vals = q.get("acceptedResponses")
        if (
            not isinstance(vals, list)
            or not vals
            or not all(
                isinstance(v, str)
                and len(v) <= 24
                and re.fullmatch(r"-?(?:\d+/[1-9]\d*|\d+(?:\.\d*)?|\.\d+)", v)
                for v in vals
            )
        ):
            issues.append("Missing or invalid numeric responses")
    else:
        issues.append("Unsupported question type")
    return issues


def identities(q):
    opts = q.get("options") or []
    body = digest(
        [
            normalize(q["passage"]),
            normalize(q["stem"]),
            [normalize(text(o.get("text"))) for o in opts if isinstance(o, dict)],
            q["assets"],
        ]
    )
    original = q.get("originalId")
    identity = "bulk-" + (digest(original.lower()) if original else body)
    answers = q.get("acceptedResponses") or []
    if q.get("type") == "spr":
        try:
            answers = sorted({str(Fraction(v)) for v in answers})
        except (ValueError, TypeError, ZeroDivisionError):
            pass
    key = digest(q.get("correctOptionId") or answers)
    fingerprint = digest(
        [
            body,
            key,
            q["domain"],
            q["skill"],
            q["difficulty"],
            q.get("explanation"),
            q.get("hints"),
            q.get("distractorExplanations"),
        ]
    )
    return identity, body, key, fingerprint
