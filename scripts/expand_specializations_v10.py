#!/usr/bin/env python3
"""Idempotent Sprint 10A specialization metadata & Wave 1 curriculum ingestion script.

Reads UPES B.Tech CSE specialization track definitions and authored Wave 1 JSON packs
from the git-ignored ``curriculum/source/derived/v10/subjects/`` directory, seeds all
10 official specialization tracks in ``specializations``, links already-seeded Sem 7
electives (CSDS4004P, CSEG4042, CSMC4009), and upserts all Wave 1 subjects, units,
topics, content blocks, and practice questions idempotently.

Usage:
    uv --directory apps/api run python ../../scripts/expand_specializations_v10.py
    uv --directory apps/api run python ../../scripts/expand_specializations_v10.py --dry-run
    uv --directory apps/api run python ../../scripts/expand_specializations_v10.py --metadata-only
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import uuid
from pathlib import Path
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

REPO_ROOT = Path(__file__).resolve().parent.parent
V10_SUBJECTS_DIR = REPO_ROOT / "curriculum" / "source" / "derived" / "v10" / "subjects"

ALL_SPECIALIZATIONS: list[dict[str, Any]] = [
    {
        "slug": "aiml",
        "code": "AIML",
        "name": "Artificial Intelligence and Machine Learning",
        "short_name": "AI & ML",
        "description": (
            "Applied ML, Deep Learning, Pattern & Visual Recognition, NLP, "
            "and Generative AI building on Sem 2 Elements of AIML."
        ),
        "starts_at_semester": 3,
        "sort_order": 1,
    },
    {
        "slug": "csdf",
        "code": "CSDF",
        "name": "Cyber Security and Digital Forensics",
        "short_name": "Cyber Security",
        "description": (
            "Defensive security, ethical hacking, network security, digital forensics, "
            "and OS/application/cloud hardening."
        ),
        "starts_at_semester": 3,
        "sort_order": 2,
    },
    {
        "slug": "ccvt",
        "code": "CCVT",
        "name": "Cloud Computing and Virtualization Technology",
        "short_name": "Cloud",
        "description": (
            "Virtualization, cloud architectures, containerization, cloud-native "
            "application engineering, and cloud security governance."
        ),
        "starts_at_semester": 3,
        "sort_order": 3,
    },
    {
        "slug": "devops",
        "code": "DEVOPS",
        "name": "DevOps",
        "short_name": "DevOps",
        "description": (
            "Source control, DevSecOps, Kubernetes orchestration, CI/CD pipelines, "
            "infrastructure provisioning, and observability."
        ),
        "starts_at_semester": 3,
        "sort_order": 4,
    },
    {
        "slug": "fsd",
        "code": "FSD",
        "name": "Full Stack Development",
        "short_name": "Full Stack",
        "description": (
            "Frontend engineering, backend APIs, microservices, cloud security, "
            "and container orchestration."
        ),
        "starts_at_semester": 3,
        "sort_order": 5,
    },
    {
        "slug": "data-science",
        "code": "DS",
        "name": "Data Science",
        "short_name": "Data Science",
        "description": (
            "Statistical foundations, visual analytics, ML/DL pipelines, NLP, "
            "and generative modeling."
        ),
        "starts_at_semester": 3,
        "sort_order": 6,
    },
    {
        "slug": "big-data",
        "code": "BD",
        "name": "Big Data",
        "short_name": "Big Data",
        "description": (
            "Distributed ingestion, large-scale storage, batch/in-memory processing, "
            "streaming, and big data security."
        ),
        "starts_at_semester": 3,
        "sort_order": 7,
    },
    {
        "slug": "graphics-gaming",
        "code": "GG",
        "name": "Graphics & Gaming",
        "short_name": "Graphics & Gaming",
        "description": (
            "Interactive 3D design, game programming, computer graphics pipelines, "
            "AR/VR, and WebGL applications."
        ),
        "starts_at_semester": 3,
        "sort_order": 8,
    },
    {
        "slug": "iot",
        "code": "IOT",
        "name": "Internet of Things (IoT)",
        "short_name": "IoT",
        "description": (
            "Sensors and microcontrollers, IoT protocols, industrial ARM embedded "
            "systems, single-board computers, and IoT analytics."
        ),
        "starts_at_semester": 3,
        "sort_order": 9,
    },
    {
        "slug": "core-cs",
        "code": "CORECS",
        "name": "Core Computer Science",
        "short_name": "Core CS",
        "description": (
            "Flexible breadth electives spanning distributed systems, mobile computing, "
            "graph theory, parallel computing, and signal processing."
        ),
        "starts_at_semester": 3,
        "sort_order": 10,
    },
]

# Already-seeded Sem 7 approved electives in kikiza_v6 mapped to their official handbook tracks.
EXISTING_ELECTIVE_LINKS: dict[str, list[str]] = {
    "CSDS4004P": ["aiml", "data-science"],
    "CSEG4042": ["core-cs"],
    "CSMC4009": ["core-cs"],
}

ALLOWED_BLOCK_KINDS = {
    "explanation",
    "analogy",
    "math",
    "example",
    "exam_note",
    "diagram_spec",
    "simulation_ref",
    "what_if_scenario",
    "code_lab_ref",
    "worked_derivation",
    "architecture_diagram",
    "checklist",
    "rubric_note",
    "cheat_sheet",
    "mcq",
    "predict_step",
    "summary",
    "flashcards",
}
ALLOWED_PILLARS = {
    "learn",
    "visualize",
    "experiment",
    "kikiza_live",
    "practice",
    "assess",
    "revise",
}
ALLOWED_DIFFICULTIES = {"introductory", "foundational", "intermediate", "advanced"}
ALLOWED_ARCHETYPES = {
    "concept_theory",
    "algorithm_code",
    "math_derivation",
    "systems_hardware",
    "lab_practical",
    "elective_survey",
}


def _load_database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        env_path = REPO_ROOT / "apps" / "api" / ".env"
        if env_path.exists():
            for line in env_path.read_text(encoding="utf-8").splitlines():
                if line.startswith("DATABASE_URL="):
                    url = line.split("=", 1)[1].strip().strip('"').strip("'")
                    break
    if not url:
        raise RuntimeError("DATABASE_URL not set and apps/api/.env missing DATABASE_URL.")
    if url.startswith("postgresql+psycopg://"):
        url = "postgresql://" + url[len("postgresql+psycopg://") :]
    return url


def _validate_pack(pack: dict[str, Any], path: Path) -> None:
    for req in ("code", "slug", "semester_number", "title", "units", "specializations"):
        if req not in pack:
            raise ValueError(f"{path.name}: missing required key '{req}'")
    if not (3 <= int(pack["semester_number"]) <= 8):
        raise ValueError(f"{path.name}: specialization semester must be 3..8")
    seen_q_codes: set[str] = set()
    for unit in pack["units"]:
        topic = unit["topic"]
        if topic["difficulty"] not in ALLOWED_DIFFICULTIES:
            raise ValueError(f"{path.name} {topic['slug']}: bad difficulty {topic['difficulty']}")
        if topic["topic_archetype"] not in ALLOWED_ARCHETYPES:
            raise ValueError(f"{path.name} {topic['slug']}: bad archetype {topic['topic_archetype']}")
        for blk in topic["content_blocks"]:
            if blk["pillar"] not in ALLOWED_PILLARS:
                raise ValueError(f"{path.name} {topic['slug']}: bad pillar {blk['pillar']}")
            if blk["content_kind"] not in ALLOWED_BLOCK_KINDS:
                raise ValueError(f"{path.name} {topic['slug']}: bad kind {blk['content_kind']}")
        for q in topic["practice_questions"]:
            if q["code"] in seen_q_codes:
                raise ValueError(f"{path.name}: duplicate question code {q['code']}")
            seen_q_codes.add(q["code"])
            opts = q.get("options") or []
            idx = q.get("correct_option_index")
            if len(opts) < 2 or not (0 <= idx < len(opts)):
                raise ValueError(f"{path.name} {q['code']}: invalid options or correct_option_index")


def _upsert_specializations(cur: psycopg.Cursor[Any]) -> dict[str, uuid.UUID]:
    spec_ids: dict[str, uuid.UUID] = {}
    for spec in ALL_SPECIALIZATIONS:
        cur.execute(
            """
            INSERT INTO specializations
                (slug, code, name, short_name, description, starts_at_semester, sort_order, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, %s, true)
            ON CONFLICT (slug) DO UPDATE SET
                code = EXCLUDED.code,
                name = EXCLUDED.name,
                short_name = EXCLUDED.short_name,
                description = EXCLUDED.description,
                starts_at_semester = EXCLUDED.starts_at_semester,
                sort_order = EXCLUDED.sort_order,
                is_active = true,
                updated_at = now()
            RETURNING id
            """,
            (
                spec["slug"],
                spec["code"],
                spec["name"],
                spec["short_name"],
                spec["description"],
                spec["starts_at_semester"],
                spec["sort_order"],
            ),
        )
        row = cur.fetchone()
        assert row is not None
        spec_ids[spec["slug"]] = row[0]
    return spec_ids


def _link_existing_electives(cur: psycopg.Cursor[Any], cv_id: uuid.UUID, spec_ids: dict[str, uuid.UUID]) -> int:
    linked = 0
    for code, slugs in EXISTING_ELECTIVE_LINKS.items():
        cur.execute(
            """
            SELECT s.id
            FROM subjects s
            JOIN semesters sem ON sem.id = s.semester_id
            WHERE sem.curriculum_version_id = %s AND s.code = %s
            LIMIT 1
            """,
            (cv_id, code),
        )
        row = cur.fetchone()
        if row is None:
            continue
        subj_id = row[0]
        cur.execute(
            """
            UPDATE subjects
            SET subject_track_type = 'specialization', updated_at = now()
            WHERE id = %s
            """,
            (subj_id,),
        )
        for slug in slugs:
            if slug in spec_ids:
                cur.execute(
                    """
                    INSERT INTO subject_specializations (subject_id, specialization_id)
                    VALUES (%s, %s)
                    ON CONFLICT (subject_id, specialization_id) DO NOTHING
                    """,
                    (subj_id, spec_ids[slug]),
                )
                linked += 1
    return linked


def _ensure_provenance_source(cur: psycopg.Cursor[Any]) -> uuid.UUID:
    cur.execute(
        """
        SELECT id FROM curriculum_sources
        WHERE document_code = %s
        LIMIT 1
        """,
        ("KIKIZA-V10-SPEC-AUTHORED",),
    )
    row = cur.fetchone()
    if row is not None:
        return row[0]
    cur.execute(
        """
        INSERT INTO curriculum_sources
            (source_type, title, document_code, edition_label, license_classification, notes)
        VALUES ('faculty_authored', %s, %s, 'v10-wave1', 'public_open', %s)
        RETURNING id
        """,
        (
            "KIKIZA Original Specialization Curriculum Packs (Wave 1)",
            "KIKIZA-V10-SPEC-AUTHORED",
            "Original authored notes, diagrams, and MCQs aligned to B.Tech CSE specialization scope.",
        ),
    )
    created = cur.fetchone()
    assert created is not None
    return created[0]


def _upsert_subject_pack(
    cur: psycopg.Cursor[Any],
    *,
    sem_ids: dict[int, uuid.UUID],
    spec_ids: dict[str, uuid.UUID],
    source_id: uuid.UUID,
    pack: dict[str, Any],
) -> tuple[int, int, int]:
    sem_num = int(pack["semester_number"])
    sem_id = sem_ids[sem_num]
    code = str(pack["code"])
    slug = str(pack["slug"])

    # Determine sequence_order idempotently: keep existing order if subject exists, else append.
    cur.execute(
        "SELECT id, sequence_order FROM subjects WHERE semester_id = %s AND code = %s LIMIT 1",
        (sem_id, code),
    )
    existing = cur.fetchone()
    if existing is not None:
        subject_id = existing[0]
        cur.execute(
            """
            UPDATE subjects SET
                slug = %s,
                title = %s,
                summary = %s,
                credits = %s,
                subject_kind = %s,
                subject_track_type = 'specialization',
                status = 'approved',
                is_demo = false,
                updated_at = now()
            WHERE id = %s
            """,
            (
                slug,
                pack["title"],
                pack.get("summary"),
                pack.get("credits"),
                pack.get("subject_kind", "elective"),
                subject_id,
            ),
        )
    else:
        cur.execute(
            "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM subjects WHERE semester_id = %s",
            (sem_id,),
        )
        next_order = int(cur.fetchone()[0])
        cur.execute(
            """
            INSERT INTO subjects (
                semester_id, code, slug, title, summary, credits,
                category, subject_kind, subject_track_type, sequence_order,
                status, is_demo
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'professional_elective', %s, 'specialization', %s, 'approved', false)
            RETURNING id
            """,
            (
                sem_id,
                code,
                slug,
                pack["title"],
                pack.get("summary"),
                pack.get("credits"),
                pack.get("subject_kind", "elective"),
                next_order,
            ),
        )
        subject_id = cur.fetchone()[0]

    # Link specialization tracks idempotently.
    for spec_slug in pack["specializations"]:
        if spec_slug not in spec_ids:
            raise ValueError(f"Unknown specialization slug '{spec_slug}' in {code}")
        cur.execute(
            """
            INSERT INTO subject_specializations (subject_id, specialization_id)
            VALUES (%s, %s)
            ON CONFLICT (subject_id, specialization_id) DO NOTHING
            """,
            (subject_id, spec_ids[spec_slug]),
        )

    unit_count = 0
    block_count = 0
    question_count = 0

    for u_idx, unit_data in enumerate(pack["units"]):
        unit_num = int(unit_data["unit_number"])
        cur.execute(
            """
            INSERT INTO units (
                subject_id, unit_number, title, summary, sequence_order,
                estimated_hours, status, is_demo
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'approved', false)
            ON CONFLICT (subject_id, unit_number) DO UPDATE SET
                title = EXCLUDED.title,
                summary = EXCLUDED.summary,
                sequence_order = EXCLUDED.sequence_order,
                estimated_hours = EXCLUDED.estimated_hours,
                status = 'approved',
                is_demo = false,
                updated_at = now()
            RETURNING id
            """,
            (
                subject_id,
                unit_num,
                unit_data["title"],
                unit_data.get("summary"),
                u_idx,
                unit_data.get("estimated_hours"),
            ),
        )
        unit_id = cur.fetchone()[0]
        unit_count += 1

        topic = unit_data["topic"]
        cur.execute(
            """
            INSERT INTO topics (
                unit_id, slug, title, summary, sequence_order,
                estimated_minutes, difficulty, topic_archetype, status, is_demo
            )
            VALUES (%s, %s, %s, %s, 0, %s, %s, %s, 'approved', false)
            ON CONFLICT (unit_id, slug) DO UPDATE SET
                title = EXCLUDED.title,
                summary = EXCLUDED.summary,
                estimated_minutes = EXCLUDED.estimated_minutes,
                difficulty = EXCLUDED.difficulty,
                topic_archetype = EXCLUDED.topic_archetype,
                status = 'approved',
                is_demo = false,
                updated_at = now()
            RETURNING id
            """,
            (
                unit_id,
                topic["slug"],
                topic["title"],
                topic.get("summary"),
                topic.get("estimated_minutes", 45),
                topic["difficulty"],
                topic["topic_archetype"],
            ),
        )
        topic_id = cur.fetchone()[0]

        # Track per-pillar sequence_order deterministically.
        pillar_orders: dict[str, int] = {}
        for blk in topic["content_blocks"]:
            pillar = blk["pillar"]
            seq = pillar_orders.get(pillar, 0)
            pillar_orders[pillar] = seq + 1
            payload = blk.get("payload_json") or {}
            cur.execute(
                """
                INSERT INTO topic_content_blocks (
                    topic_id, pillar, content_kind, title, body_markdown,
                    payload_json, sequence_order, origin_kind, status
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, 'authored', 'published')
                ON CONFLICT (topic_id, pillar, sequence_order) DO UPDATE SET
                    content_kind = EXCLUDED.content_kind,
                    title = EXCLUDED.title,
                    body_markdown = EXCLUDED.body_markdown,
                    payload_json = EXCLUDED.payload_json,
                    origin_kind = 'authored',
                    status = 'published',
                    updated_at = now()
                """,
                (
                    topic_id,
                    pillar,
                    blk["content_kind"],
                    blk["title"],
                    blk.get("body_markdown"),
                    Jsonb(payload),
                    seq,
                ),
            )
            block_count += 1

        # Remove stale extra blocks if a pack shrunk on re-authoring.
        for pillar, count_for_pillar in pillar_orders.items():
            cur.execute(
                """
                DELETE FROM topic_content_blocks
                WHERE topic_id = %s AND pillar = %s AND sequence_order >= %s
                """,
                (topic_id, pillar, count_for_pillar),
            )

        for q_idx, q in enumerate(topic["practice_questions"]):
            cur.execute(
                """
                INSERT INTO practice_questions (
                    topic_id, code, question_type, prompt, options_json,
                    correct_option_index, explanation, difficulty, marks,
                    sequence_order, origin_kind, status, is_demo
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'authored', 'published', false)
                ON CONFLICT (topic_id, code) DO UPDATE SET
                    question_type = EXCLUDED.question_type,
                    prompt = EXCLUDED.prompt,
                    options_json = EXCLUDED.options_json,
                    correct_option_index = EXCLUDED.correct_option_index,
                    explanation = EXCLUDED.explanation,
                    difficulty = EXCLUDED.difficulty,
                    marks = EXCLUDED.marks,
                    sequence_order = EXCLUDED.sequence_order,
                    origin_kind = 'authored',
                    status = 'published',
                    is_demo = false,
                    updated_at = now()
                """,
                (
                    topic_id,
                    q["code"],
                    q.get("question_type", "mcq"),
                    q["prompt"],
                    Jsonb(q["options"]),
                    int(q["correct_option_index"]),
                    q["explanation"],
                    q.get("difficulty", "foundational"),
                    int(q.get("marks", 1)),
                    q_idx,
                ),
            )
            question_count += 1

        # Idempotent provenance link on topic.
        cur.execute(
            """
            SELECT 1 FROM curriculum_source_refs
            WHERE source_id = %s AND topic_id = %s LIMIT 1
            """,
            (source_id, topic_id),
        )
        if cur.fetchone() is None:
            cur.execute(
                """
                INSERT INTO curriculum_source_refs (
                    source_id, topic_id, section_ref, import_method,
                    verification_status, reviewed_by, notes
                )
                VALUES (%s, %s, %s, 'manual_entry', 'verified', 'KIKIZA Sprint 10A', %s)
                """,
                (
                    source_id,
                    topic_id,
                    f"{code} Unit {unit_num}",
                    f"Original authored Wave 1 specialization topic for {code}.",
                ),
            )

    return unit_count, block_count, question_count


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed UPES CSE specializations & Wave 1 packs")
    parser.add_argument("--dry-run", action="store_true", help="Validate packs and roll back DB changes")
    parser.add_argument("--metadata-only", action="store_true", help="Only seed specializations & existing elective links")
    args = parser.parse_args()

    packs: list[dict[str, Any]] = []
    if not args.metadata_only and V10_SUBJECTS_DIR.exists():
        for path in sorted(V10_SUBJECTS_DIR.glob("*.json")):
            pack = json.loads(path.read_text(encoding="utf-8"))
            _validate_pack(pack, path)
            packs.append(pack)
    print(f"Validated {len(packs)} Wave 1 subject JSON pack(s) from {V10_SUBJECTS_DIR}")

    db_url = _load_database_url()
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id FROM curriculum_versions
                WHERE programme_key = 'btech-cse' AND status = 'approved'
                ORDER BY is_demo ASC, approved_at DESC NULLS LAST, created_at DESC
                LIMIT 1
                """
            )
            cv_row = cur.fetchone()
            if cv_row is None:
                raise RuntimeError("No approved curriculum version found.")
            cv_id: uuid.UUID = cv_row[0]

            cur.execute(
                "SELECT semester_number, id FROM semesters WHERE curriculum_version_id = %s",
                (cv_id,),
            )
            sem_ids = {int(row[0]): row[1] for row in cur.fetchall()}

            spec_ids = _upsert_specializations(cur)
            linked_existing = _link_existing_electives(cur, cv_id, spec_ids)
            source_id = _ensure_provenance_source(cur)

            total_units = total_blocks = total_questions = 0
            for pack in packs:
                u, b, q = _upsert_subject_pack(
                    cur,
                    sem_ids=sem_ids,
                    spec_ids=spec_ids,
                    source_id=source_id,
                    pack=pack,
                )
                total_units += u
                total_blocks += b
                total_questions += q
                print(f"  UPSERT {pack['code']:10} (Sem {pack['semester_number']}): {u:2} units, {b:3} blocks, {q:2} Qs")

            # Print full database totals after upsert.
            cur.execute("SELECT COUNT(*) FROM specializations")
            c_specs = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM subjects WHERE status = 'approved'")
            c_subjs = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM subjects WHERE status = 'approved' AND subject_track_type = 'specialization'")
            c_spec_subjs = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM subject_specializations")
            c_links = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM topics WHERE status = 'approved'")
            c_topics = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM topic_content_blocks WHERE status = 'published'")
            c_blocks = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM practice_questions WHERE status = 'published'")
            c_qs = cur.fetchone()[0]

            print(
                f"\nSUMMARY ({'DRY-RUN' if args.dry_run else 'COMMITTED'}): "
                f"specializations={c_specs}, existing_linked={linked_existing}, "
                f"approved_subjects={c_subjs} (specialization={c_spec_subjs}), "
                f"subject_spec_links={c_links}, approved_topics={c_topics}, "
                f"published_blocks={c_blocks}, published_questions={c_qs}"
            )
            print(f"Wave 1 pack rows processed: subjects={len(packs)}, units={total_units}, blocks={total_blocks}, questions={total_questions}")

        if args.dry_run:
            conn.rollback()
        else:
            conn.commit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
