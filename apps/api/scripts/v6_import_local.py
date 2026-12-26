"""Isolated local importer for PRAXIS-authored v5/v5.2 learning content (`praxis_v6`).

Safeguards:
- Validates the bundle via ``v5_content_import.validate_v5_bundle`` before touching PostgreSQL.
- HARD REFUSES to write to the ``praxis`` development database (must use an isolated DB such
  as ``praxis_v6`` or ``praxis_test``).
- Imports content honestly with ``CurriculumVersion.status='needs_review'`` and child
  records as ``status='draft'`` / ``origin_kind='authored'`` — NEVER promotes AI-authored
  content to ``reviewed``, ``approved``, or ``published``.
- Strips restricted institutional identifiers/page refs (e.g. ``upes-`` prefixes and handbook
  page numbers) from student-facing columns; provenance remains solely in git-ignored local files.
- Completely idempotent and transactional (atomic rollback on any error).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

# Allow running directly via `uv run python scripts/v6_import_local.py`
_SCRIPTS_DIR = Path(__file__).resolve().parent
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))

from v5_content_import import validate_v5_bundle  # noqa: E402

from praxis_api.modules.admin.models import AcademicReviewItem  # noqa: E402
from praxis_api.modules.assessments.models import Assessment, AssessmentQuestion  # noqa: E402
from praxis_api.modules.curriculum.models import (  # noqa: E402
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    TopicContentBlock,
    Unit,
)
from praxis_api.modules.practice.models import PracticeQuestion  # noqa: E402
from praxis_api.modules.revision.models import RevisionCard  # noqa: E402

_SEMESTER_TITLES = {
    1: "Semester 1 — Foundations",
    2: "Semester 2 — Core Computing & Systems",
    3: "Semester 3 — Algorithms, Data & Architecture",
    4: "Semester 4 — Software Engineering & Theory",
    5: "Semester 5 — Systems & Machine Learning",
    6: "Semester 6 — Compilers, Networks & Security",
    7: "Semester 7 — Distributed Systems & Electives",
    8: "Semester 8 — Capstone & Exploration",
}

_DIFF_MAP = {
    "easy": "foundational",
    "medium": "intermediate",
    "hard": "advanced",
    "introductory": "introductory",
    "foundational": "foundational",
    "intermediate": "intermediate",
    "advanced": "advanced",
}

_SUBJECT_KIND_MAP = {
    "core": "core",
    "lab": "lab",
    "project": "project",
    "open_elective": "elective",
    "program_elective": "elective",
    "elective": "elective",
    "seminar": "seminar",
}

_QTYPE_ALLOWED = {
    "mcq",
    "predict_output",
    "debug_python",
    "coding_python",
    "numerical",
    "conceptual",
    "true_false",
    "application",
    "multi_select",
    "code_output",
    "debugging",
}


def _slugify(value: str) -> str:
    clean = re.sub(r"\bupes[-_\s]*", "", value.lower())
    clean = re.sub(r"[^a-z0-9]+", "-", clean).strip("-")
    return clean or "item"


def _scrub_restricted_text(text: str) -> str:
    """Remove institutional prefix tokens/handbook page refs from student-facing strings."""
    out = re.sub(r"\bupes[-_]", "", text, flags=re.IGNORECASE)
    out = re.sub(r"\bUPES\b", "institution", out)
    out = re.sub(r"\(handbook p\.\s*\d+\)", "", out, flags=re.IGNORECASE)
    return out.strip()


def _assert_safe_database(database_url: str) -> str:
    parsed = urlparse(database_url)
    db_name = (parsed.path or "").lstrip("/")
    if not database_url.startswith("postgresql+psycopg://"):
        raise ValueError("DATABASE_URL must explicitly use postgresql+psycopg://")
    if db_name == "praxis":
        raise RuntimeError(
            "REFUSED: v6_import_local.py will NOT modify the 'praxis' development database. "
            "Target an isolated DB such as 'praxis_v6' or 'praxis_test'."
        )
    if parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
        raise RuntimeError(
            f"REFUSED: non-local host '{parsed.hostname}' blocked for local v6 preview import."
        )
    return db_name


def _subject_kind_for(entry: dict[str, Any]) -> str:
    raw = str(entry.get("selection_kind") or entry.get("category") or "core").lower()
    if raw in _SUBJECT_KIND_MAP:
        return _SUBJECT_KIND_MAP[raw]
    if "lab" in raw:
        return "lab"
    if "project" in raw:
        return "project"
    if "elective" in raw:
        return "elective"
    return "core"


def _topic_archetype_for(entry: dict[str, Any], has_labs: bool) -> str:
    code = str(entry.get("code", "")).upper()
    if has_labs or code.endswith("P"):
        return "lab_practical"
    if code.startswith("MATH"):
        return "math_derivation"
    if code in ("CSEG1032", "CSEG2060", "CSEG2080", "CSEG4042"):
        return "systems_hardware"
    if code in ("CSEG1041", "CSEG1043", "CSEG1021", "CSEG1044", "CSEG3015"):
        return "algorithm_code"
    if entry.get("category") in ("program_elective", "open_elective"):
        return "elective_survey"
    return "concept_theory"


def _load_json(bundle_dir: Path, name: str, key: str) -> list[dict[str, Any]]:
    data = json.loads((bundle_dir / name).read_text(encoding="utf-8"))
    items = data.get(key, [])
    return [x for x in items if isinstance(x, dict)]


def _build_lesson_blocks(
    lesson: dict[str, Any], lab_guides: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    seq: dict[str, int] = {}

    def _add(pillar: str, kind: str, title: str, body: str | None, payload: dict[str, Any]) -> None:
        idx = seq.get(pillar, 0)
        seq[pillar] = idx + 1
        blocks.append(
            {
                "pillar": pillar,
                "content_kind": kind,
                "title": _scrub_restricted_text(title)[:200],
                "body_markdown": _scrub_restricted_text(body) if body else None,
                "payload_json": payload,
                "sequence_order": idx,
            }
        )

    objectives = lesson.get("learning_objectives") or []
    core = str(lesson.get("core_explanation") or lesson.get("body_markdown") or "").strip()
    if core:
        _add(
            "learn",
            "explanation",
            "Core Explanation",
            core,
            {"objectives": [_scrub_restricted_text(str(o)) for o in objectives]},
        )

    for idx, sec in enumerate(lesson.get("sections") or []):
        if isinstance(sec, dict):
            sec_title = str(sec.get("title") or f"Section {idx + 1}")
            sec_content = str(sec.get("content") or sec.get("body") or "").strip()
            sec_example = str(sec.get("worked_example") or "").strip()
            if sec_content:
                _add(
                    "learn",
                    "explanation",
                    sec_title,
                    sec_content,
                    {"added_in": str(sec.get("added_in") or "v5")},
                )
            if sec_example:
                _add("experiment", "example", f"Worked Example — {sec_title}", sec_example, {})

    terms = lesson.get("key_terminology") or lesson.get("key_concepts") or []
    if terms:
        _add(
            "learn",
            "summary",
            "Key Definitions & Concepts",
            None,
            {"items": terms if isinstance(terms, list) else [str(terms)]},
        )

    examples = lesson.get("worked_examples") or []
    if isinstance(examples, list):
        for i, ex in enumerate(examples, 1):
            body = json.dumps(ex, ensure_ascii=False, indent=2) if not isinstance(ex, str) else ex
            _add("experiment", "example", f"Worked Example {i}", body, {})

    misconceptions = lesson.get("common_misconceptions") or []
    if misconceptions:
        txt = (
            "\n".join(f"- {m}" for m in misconceptions)
            if isinstance(misconceptions, list)
            else str(misconceptions)
        )
        _add("learn", "analogy", "Common Mistakes & Misconceptions", txt, {})

    exam_note = lesson.get("exam_perspective")
    if exam_note:
        _add(
            "assess",
            "exam_note",
            "Exam Perspective",
            exam_note if isinstance(exam_note, str) else json.dumps(exam_note, ensure_ascii=False),
            {},
        )

    rev = lesson.get("revision_summary")
    if rev:
        _add(
            "revise",
            "cheat_sheet",
            "Revision Summary",
            rev if isinstance(rev, str) else json.dumps(rev, ensure_ascii=False),
            {},
        )

    diag = lesson.get("diagram_spec") or {}
    diag_code = str(
        diag.get("code") or diag.get("mermaid") or lesson.get("mermaid_diagram") or ""
    ).strip()
    if diag_code:
        _add(
            "visualize",
            "diagram_spec",
            str(diag.get("title") or "Concept Diagram"),
            None,
            {"format": "mermaid", "code": _scrub_restricted_text(diag_code)},
        )

    for lab in lab_guides:
        _add(
            "praxis_live",
            "code_lab_ref",
            f"Lab {lab.get('exp', '')}: {lab.get('title', 'Lab Guide')}",
            _scrub_restricted_text(str(lab.get("objective") or "")),
            {
                "lab_code": _slugify(str(lab.get("id") or "")),
                "command": lab.get("command"),
                "code": lab.get("code"),
                "expected_output": lab.get("expected_output"),
                "procedure": lab.get("procedure"),
                "viva_qa": lab.get("viva_qa"),
                "troubleshooting": lab.get("troubleshooting"),
            },
        )
    return blocks


def import_v6_bundle(
    *,
    database_url: str,
    bundle_dir: Path,
    version_tag: str = "v5.2",
    version_code: str = "btech-cse-v6-local",
) -> dict[str, int]:
    """Transactionally and idempotently import a validated v5/v5.2 bundle into an isolated DB."""
    db_name = _assert_safe_database(database_url)
    report = validate_v5_bundle(bundle_dir, mode="validate-only", version_tag=version_tag)
    if not report.passed:
        raise ValueError(f"Bundle validation failed: {report.errors[:5]}")

    selected = _load_json(bundle_dir, f"selected-subjects-{version_tag}.json", "entries")
    lessons = _load_json(bundle_dir, f"lessons-{version_tag}.json", "lessons")
    questions = _load_json(bundle_dir, f"question-bank-{version_tag}.json", "questions")
    assessments = _load_json(bundle_dir, f"assessments-{version_tag}.json", "assessments")
    flashcards = _load_json(bundle_dir, f"flashcards-{version_tag}.json", "flashcards")
    lab_guides = _load_json(bundle_dir, f"lab-guides-{version_tag}.json", "lab_guides")
    review_path = bundle_dir / f"academic-review-queue-{version_tag}.json"
    review_items = _load_json(bundle_dir, review_path.name, "items") if review_path.exists() else []

    labs_by_subject: dict[str, list[dict[str, Any]]] = {}
    for lab in lab_guides:
        labs_by_subject.setdefault(str(lab.get("subject_code", "")), []).append(lab)

    counts = {
        "semesters": 0,
        "subjects": 0,
        "units": 0,
        "topics": 0,
        "blocks": 0,
        "questions": 0,
        "assessments": 0,
        "flashcards": 0,
        "review_items": 0,
    }
    engine = create_engine(database_url)
    try:
        with Session(engine) as db:
            # Single atomic transaction — rolls back completely on any error!
            cv = db.execute(
                select(CurriculumVersion).where(
                    CurriculumVersion.programme_key == "btech-cse",
                    CurriculumVersion.version_code == version_code,
                )
            ).scalar_one_or_none()
            if cv is None:
                cv = CurriculumVersion(
                    programme_key="btech-cse",
                    version_code=version_code,
                    title="B.Tech CSE — Local Authored Preview (Unpublished)",
                    status="needs_review",
                    is_demo=False,
                    review_note=(
                        "Imported locally from PRAXIS-authored v5.2 bundle for isolated "
                        f"integration testing ({db_name}). Not faculty-reviewed or published."
                    ),
                )
                db.add(cv)
                db.flush()

            # 1. Semesters 1..8
            sem_by_num: dict[int, Semester] = {}
            for sem_num in range(1, 9):
                sem = db.execute(
                    select(Semester).where(
                        Semester.curriculum_version_id == cv.id,
                        Semester.semester_number == sem_num,
                    )
                ).scalar_one_or_none()
                if sem is None:
                    sem = Semester(
                        curriculum_version_id=cv.id,
                        semester_number=sem_num,
                        title=_SEMESTER_TITLES[sem_num],
                        sequence_order=sem_num - 1,
                    )
                    db.add(sem)
                    db.flush()
                    counts["semesters"] += 1
                sem_by_num[sem_num] = sem

            # 2. Subjects, Units, Topics, Content Blocks
            subj_by_code: dict[str, Subject] = {}
            topic_by_unit_id: dict[str, Topic] = {}
            primary_topic_by_subj: dict[str, Topic] = {}
            subj_seq: dict[int, int] = {}

            lessons_by_unit_id = {str(ls["unit_id"]): ls for ls in lessons if ls.get("unit_id")}
            lessons_by_subj: dict[str, list[dict[str, Any]]] = {}
            for ls in lessons:
                lessons_by_subj.setdefault(str(ls.get("subject_code", "")), []).append(ls)

            for entry in selected:
                sem_num = int(entry["semester_number"])
                code = str(entry["code"])
                slug = _slugify(str(entry.get("slug") or code))
                seq_idx = subj_seq.get(sem_num, 0)
                subj_seq[sem_num] = seq_idx + 1
                sem = sem_by_num[sem_num]

                subj = db.execute(
                    select(Subject).where(Subject.semester_id == sem.id, Subject.code == code)
                ).scalar_one_or_none()
                if subj is None:
                    subj = Subject(
                        semester_id=sem.id,
                        code=code,
                        slug=slug,
                        title=_scrub_restricted_text(str(entry["title"])),
                        summary=(
                            f"Semester {sem_num} {entry.get('category', 'core')} course "
                            f"({entry.get('credits', 0)} credits) — authored draft."
                        ),
                        credits=Decimal(str(entry.get("credits") or 0)),
                        category=str(entry.get("category") or "core"),
                        subject_kind=_subject_kind_for(entry),
                        sequence_order=seq_idx,
                        status="needs_review",
                        is_demo=False,
                    )
                    db.add(subj)
                    db.flush()
                    counts["subjects"] += 1
                subj_by_code[code] = subj

                all_units = list(entry.get("introductory_sections") or []) + list(
                    entry.get("units") or []
                )
                subj_labs = labs_by_subject.get(code, [])
                archetype = _topic_archetype_for(entry, bool(subj_labs))

                if not all_units:
                    # Preserve non-conventional Sem 8 entries (project / exploratory slot) natively.
                    slot_unit = db.execute(
                        select(Unit).where(Unit.subject_id == subj.id, Unit.unit_number == 0)
                    ).scalar_one_or_none()
                    if slot_unit is None:
                        slot_unit = Unit(
                            subject_id=subj.id,
                            unit_number=0,
                            title="Project & Exploratory Workspace"
                            if _subject_kind_for(entry) == "project"
                            else "Open Elective Exploration Slot",
                            summary=(
                                "Non-conventional capstone/elective structure preserved "
                                "without fabricating formal units."
                            ),
                            sequence_order=0,
                            status="needs_review",
                            is_demo=False,
                        )
                        db.add(slot_unit)
                        db.flush()
                        counts["units"] += 1
                    special_ls = (lessons_by_subj.get(code) or [{}])[0]
                    t_slug = _slugify(f"{code}-workspace")
                    topic = db.execute(
                        select(Topic).where(Topic.unit_id == slot_unit.id, Topic.slug == t_slug)
                    ).scalar_one_or_none()
                    if topic is None:
                        topic = Topic(
                            unit_id=slot_unit.id,
                            slug=t_slug,
                            title=_scrub_restricted_text(
                                str(special_ls.get("title") or entry["title"])
                            ),
                            sequence_order=0,
                            estimated_minutes=int(special_ls.get("estimated_minutes") or 45),
                            difficulty="intermediate",
                            topic_archetype=archetype,
                            status="needs_review",
                            is_demo=False,
                        )
                        db.add(topic)
                        db.flush()
                        counts["topics"] += 1
                        for blk in _build_lesson_blocks(special_ls, []):
                            db.add(
                                TopicContentBlock(
                                    topic_id=topic.id,
                                    origin_kind="authored",
                                    status="draft",
                                    **blk,
                                )
                            )
                            counts["blocks"] += 1
                    primary_topic_by_subj[code] = topic
                    continue

                for u_seq, u in enumerate(all_units):
                    u_num = int(u.get("unit_number", u_seq))
                    u_id_raw = str(u["id"])
                    unit = db.execute(
                        select(Unit).where(Unit.subject_id == subj.id, Unit.unit_number == u_num)
                    ).scalar_one_or_none()
                    if unit is None:
                        unit = Unit(
                            subject_id=subj.id,
                            unit_number=u_num,
                            title=_scrub_restricted_text(str(u.get("title") or f"Unit {u_num}")),
                            sequence_order=u_seq,
                            status="needs_review",
                            is_demo=False,
                        )
                        db.add(unit)
                        db.flush()
                        counts["units"] += 1

                    ls_opt = lessons_by_unit_id.get(u_id_raw)
                    t_slug = _slugify(f"{code}-u{u_num}")
                    topic = db.execute(
                        select(Topic).where(Topic.unit_id == unit.id, Topic.slug == t_slug)
                    ).scalar_one_or_none()
                    if topic is None:
                        topic = Topic(
                            unit_id=unit.id,
                            slug=t_slug,
                            title=_scrub_restricted_text(
                                str(
                                    (ls_opt or {}).get("title")
                                    or u.get("title")
                                    or f"{code} Unit {u_num}"
                                )
                            ),
                            sequence_order=0,
                            estimated_minutes=int((ls_opt or {}).get("estimated_minutes") or 35),
                            difficulty="foundational"
                            if sem_num <= 2
                            else ("intermediate" if sem_num <= 5 else "advanced"),
                            topic_archetype=archetype,
                            status="needs_review",
                            is_demo=False,
                        )
                        db.add(topic)
                        db.flush()
                        counts["topics"] += 1
                        if ls_opt:
                            attach_labs = subj_labs if u_seq == len(all_units) - 1 else []
                            for blk in _build_lesson_blocks(ls_opt, attach_labs):
                                db.add(
                                    TopicContentBlock(
                                        topic_id=topic.id,
                                        origin_kind="authored",
                                        status="draft",
                                        **blk,
                                    )
                                )
                                counts["blocks"] += 1
                    topic_by_unit_id[u_id_raw] = topic
                    primary_topic_by_subj.setdefault(code, topic)

            # 3. Practice Questions (ALL 584, ALL 8 types)
            q_uuid_by_raw_id: dict[str, uuid.UUID] = {}
            q_seq_by_topic: dict[uuid.UUID, int] = {}
            for q in questions:
                raw_id = str(q.get("id") or q.get("question_id"))
                q_code = _slugify(raw_id)
                u_id_raw = str(q.get("unit_id") or "")
                subj_code = str(q.get("subject_code") or "")
                topic = topic_by_unit_id.get(u_id_raw) or primary_topic_by_subj.get(subj_code)
                if topic is None:
                    raise ValueError(
                        f"Question {raw_id}: cannot resolve topic for unit={u_id_raw!r}"
                    )

                existing_q = db.execute(
                    select(PracticeQuestion).where(
                        PracticeQuestion.topic_id == topic.id,
                        PracticeQuestion.code == q_code,
                    )
                ).scalar_one_or_none()
                if existing_q is not None:
                    q_uuid_by_raw_id[raw_id] = existing_q.id
                    q_seq_by_topic[topic.id] = max(
                        q_seq_by_topic.get(topic.id, 0), existing_q.sequence_order + 1
                    )
                    continue

                opts = [str(o) for o in (q.get("options") or [])]
                if len(opts) < 2:
                    opts = ["Option A", "Option B"]
                ans = q.get("correct_answer")
                correct_indices: list[int] | None = None
                if isinstance(ans, list):
                    correct_indices = sorted({opts.index(str(a)) for a in ans if str(a) in opts})
                    correct_idx = correct_indices[0] if correct_indices else 0
                elif isinstance(ans, str) and ans in opts:
                    correct_idx = opts.index(ans)
                else:
                    correct_idx = 0

                qtype = str(q.get("question_type") or "mcq").lower()
                if qtype not in _QTYPE_ALLOWED:
                    qtype = "mcq"
                seq_num = q_seq_by_topic.get(topic.id, 0)
                q_seq_by_topic[topic.id] = seq_num + 1

                pq = PracticeQuestion(
                    topic_id=topic.id,
                    code=q_code,
                    question_type=qtype,
                    prompt=_scrub_restricted_text(str(q.get("prompt") or "")),
                    options_json=[_scrub_restricted_text(o) for o in opts],
                    correct_option_index=correct_idx,
                    correct_indices_json=correct_indices,
                    marks=max(1, int(q.get("marks") or 1)),
                    explanation=_scrub_restricted_text(str(q.get("explanation") or "")),
                    difficulty=_DIFF_MAP.get(
                        str(q.get("difficulty") or "foundational").lower(), "foundational"
                    ),
                    sequence_order=seq_num,
                    origin_kind="authored",
                    status="draft",
                    is_demo=False,
                )
                db.add(pq)
                db.flush()
                q_uuid_by_raw_id[raw_id] = pq.id
                counts["questions"] += 1

            # 4. Assessments (ALL 22)
            for a in assessments:
                raw_aid = str(a.get("id") or a.get("assessment_id"))
                a_slug = _slugify(raw_aid)
                subj = subj_by_code.get(str(a.get("subject_code") or ""))
                existing_a = db.execute(
                    select(Assessment).where(Assessment.slug == a_slug)
                ).scalar_one_or_none()
                if existing_a is not None:
                    continue
                dur = max(5, min(180, int(a.get("duration_minutes") or 30)))
                total_m = max(1, int(a.get("total_marks") or 100))
                pass_m = int(a.get("pass_marks") or int(total_m * 0.4))
                pass_pct = max(0, min(100, round((pass_m / total_m) * 100)))
                assess = Assessment(
                    subject_id=subj.id if subj else None,
                    topic_id=None,
                    slug=a_slug,
                    title=_scrub_restricted_text(str(a.get("title") or raw_aid)),
                    description=_scrub_restricted_text(
                        str(
                            a.get("instructions")
                            or "Timed subject assessment (local authored draft)."
                        )
                    ),
                    assessment_kind="unit_test",
                    time_limit_minutes=dur,
                    passing_score_pct=pass_pct,
                    status="draft",
                    is_demo=False,
                )
                db.add(assess)
                db.flush()
                counts["assessments"] += 1
                seen_q: set[uuid.UUID] = set()
                order = 0
                for qid_raw in a.get("question_ids") or []:
                    qid_uuid = q_uuid_by_raw_id.get(str(qid_raw))
                    if qid_uuid is None or qid_uuid in seen_q:
                        continue
                    seen_q.add(qid_uuid)
                    db.add(
                        AssessmentQuestion(
                            assessment_id=assess.id,
                            question_id=qid_uuid,
                            sequence_order=order,
                            points=1,
                        )
                    )
                    order += 1

            # 5. Revision Flashcards (ALL 238)
            for fc in flashcards:
                u_id_raw = str(fc.get("unit_id") or "")
                subj_code = str(fc.get("subject_code") or "")
                topic = topic_by_unit_id.get(u_id_raw) or primary_topic_by_subj.get(subj_code)
                if topic is None:
                    continue
                front = _scrub_restricted_text(str(fc.get("front") or "").strip())
                back = _scrub_restricted_text(str(fc.get("back") or "").strip())
                if not front or not back:
                    continue
                exists_fc = db.execute(
                    select(RevisionCard).where(
                        RevisionCard.topic_id == topic.id,
                        RevisionCard.owner_user_id.is_(None),
                        RevisionCard.front_text == front,
                    )
                ).scalar_one_or_none()
                if exists_fc is not None:
                    continue
                db.add(
                    RevisionCard(
                        topic_id=topic.id,
                        owner_user_id=None,
                        front_text=front,
                        back_text=back,
                        difficulty="foundational",
                        origin_kind="authored",
                        status="draft",
                    )
                )
                counts["flashcards"] += 1

            # 6. Admin-only Academic Review Queue (ALL 39 items, ZERO auto-approvals)
            for ri in review_items:
                item_code = _slugify(str(ri.get("review_id") or ri.get("source_id")))
                exists_ri = db.execute(
                    select(AcademicReviewItem).where(AcademicReviewItem.item_code == item_code)
                ).scalar_one_or_none()
                if exists_ri is not None:
                    continue
                topic = topic_by_unit_id.get(str(ri.get("unit_id") or ""))
                db.add(
                    AcademicReviewItem(
                        item_code=item_code,
                        subject_code=str(ri.get("subject_code") or ""),
                        unit_number=ri.get("unit_number"),
                        topic_id=topic.id if topic else None,
                        current_interpretation=_scrub_restricted_text(
                            str(ri.get("current_interpretation") or "")
                        ),
                        reason_for_uncertainty=_scrub_restricted_text(
                            str(ri.get("reason_for_uncertainty") or "")
                        ),
                        proposed_resolution=_scrub_restricted_text(
                            str(ri.get("proposed_resolution") or "")
                        ),
                        review_status="needs_review",
                        reviewer_user_id=None,
                        reviewer_note=None,
                        reviewed_at=None,
                    )
                )
                counts["review_items"] += 1

            db.commit()
    finally:
        engine.dispose()
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Import validated v5/v5.2 authored content into an isolated local PostgreSQL DB."
        )
    )
    parser.add_argument("bundle_dir", type=Path)
    parser.add_argument("--version-tag", default="v5.2")
    parser.add_argument("--version-code", default="btech-cse-v6-local")
    parser.add_argument("--database-url", default=os.getenv("DATABASE_URL"))
    args = parser.parse_args()
    if not args.database_url:
        raise SystemExit("ERROR: --database-url or DATABASE_URL is required.")
    counts = import_v6_bundle(
        database_url=args.database_url,
        bundle_dir=args.bundle_dir,
        version_tag=args.version_tag,
        version_code=args.version_code,
    )
    print(json.dumps({"status": "IMPORTED_LOCAL_DRAFT", "created": counts}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
