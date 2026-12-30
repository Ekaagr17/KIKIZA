"""Idempotent Sprint 8B curriculum expander for KIKIZA (Semesters 1-8).

Reads original, git-ignored authored JSON packs from:
  - curriculum/source/derived/v7/subjects/*.json
  - curriculum/source/derived/v7/existing_backfill/backfill.json

Guarantees:
  - 100% idempotent (safe to re-run indefinitely; zero duplicate rows).
  - Never prints credentials or DATABASE_URL.
  - Validates inner JSON blocks, Mermaid headers, and MCQ bounds before writing.
  - Sets new subjects/units/topics to status='approved' and blocks/questions to
    status='published', origin_kind='authored'.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

try:
    import psycopg
except ImportError:
    print("ERROR: psycopg is required. Run with apps/api/.venv/Scripts/python.exe", file=sys.stderr)
    sys.exit(1)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PACK_DIR = REPO_ROOT / "curriculum" / "source" / "derived" / "v7"
DEFAULT_ENV_PATH = REPO_ROOT / "apps" / "api" / ".env"

ALLOWED_MERMAID_HEADERS = (
    "flowchart ",
    "flowchart\n",
    "graph ",
    "graph\n",
    "sequenceDiagram",
    "stateDiagram-v2",
    "stateDiagram",
    "classDiagram",
    "erDiagram",
    "xychart-beta",
)

ALLOWED_DIFFICULTIES = {"introductory", "foundational", "intermediate", "advanced"}
ALLOWED_ARCHETYPES = {
    "concept_theory",
    "algorithm_code",
    "math_derivation",
    "systems_hardware",
    "lab_practical",
    "elective_survey",
}
ALLOWED_SUBJECT_KINDS = {
    "core",
    "lab",
    "elective",
    "project",
    "seminar",
    "mandatory_non_credit",
}


def load_database_url() -> str:
    env_url = os.getenv("DATABASE_URL")
    if env_url:
        return _normalize_psycopg_url(env_url)
    if DEFAULT_ENV_PATH.exists():
        for line in DEFAULT_ENV_PATH.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if s.startswith("DATABASE_URL="):
                raw = s.split("=", 1)[1].strip().strip('"').strip("'")
                return _normalize_psycopg_url(raw)
    raise RuntimeError("DATABASE_URL not set and apps/api/.env not found.")


def _normalize_psycopg_url(url: str) -> str:
    if url.startswith("postgresql+psycopg://"):
        return "postgresql://" + url[len("postgresql+psycopg://") :]
    return url


def validate_block(block: dict[str, Any], ctx: str) -> None:
    pillar = block["pillar"]
    kind = block["content_kind"]
    md = block.get("body_markdown") or ""
    payload = block.get("payload_json") or {}

    if kind == "diagram_spec":
        code = str(payload.get("code") or "").strip()
        if not code.startswith(ALLOWED_MERMAID_HEADERS):
            raise ValueError(f"{ctx}: invalid Mermaid header in {kind}: {code[:40]!r}")
    if kind == "example" and md.strip().startswith("{"):
        parsed = json.loads(md)
        if not isinstance(parsed, dict) or not (parsed.get("title") or parsed.get("problem")):
            raise ValueError(f"{ctx}: worked example JSON missing title/problem")
    if kind == "cheat_sheet" and md.strip().startswith("["):
        parsed = json.loads(md)
        if not isinstance(parsed, list) or len(parsed) == 0:
            raise ValueError(f"{ctx}: cheat_sheet JSON array must be non-empty")
    if pillar not in {"learn", "visualize", "experiment", "kikiza_live", "practice", "assess", "revise"}:
        raise ValueError(f"{ctx}: invalid pillar {pillar!r}")


def validate_question(q: dict[str, Any], ctx: str) -> None:
    opts = q["options"]
    if not isinstance(opts, list) or len(opts) < 2:
        raise ValueError(f"{ctx}: options must be list of >=2 strings")
    idx = int(q["correct_option_index"])
    if idx < 0 or idx >= len(opts):
        raise ValueError(f"{ctx}: correct_option_index {idx} out of bounds")
    diff = q.get("difficulty", "foundational")
    if diff not in ALLOWED_DIFFICULTIES:
        raise ValueError(f"{ctx}: invalid difficulty {diff!r}")
    if not str(q.get("prompt") or "").strip() or not str(q.get("explanation") or "").strip():
        raise ValueError(f"{ctx}: empty prompt or explanation")


def get_counts(cur: psycopg.Cursor[Any]) -> dict[str, int]:
    cur.execute(
        """
        SELECT
          (SELECT count(*) FROM subjects WHERE status = 'approved') AS approved_subjects,
          (SELECT count(*) FROM units u JOIN subjects s ON s.id = u.subject_id WHERE s.status = 'approved') AS approved_units,
          (SELECT count(*) FROM topics t JOIN units u ON u.id = t.unit_id JOIN subjects s ON s.id = u.subject_id WHERE s.status = 'approved') AS approved_topics,
          (SELECT count(*) FROM topic_content_blocks b JOIN topics t ON t.id = b.topic_id JOIN units u ON u.id = t.unit_id JOIN subjects s ON s.id = u.subject_id WHERE s.status = 'approved') AS approved_blocks,
          (SELECT count(*) FROM practice_questions q JOIN topics t ON t.id = q.topic_id JOIN units u ON u.id = t.unit_id JOIN subjects s ON s.id = u.subject_id WHERE s.status = 'approved') AS approved_questions
        """
    )
    row = cur.fetchone()
    return {
        "approved_subjects": int(row[0]),
        "approved_units": int(row[1]),
        "approved_topics": int(row[2]),
        "approved_blocks": int(row[3]),
        "approved_questions": int(row[4]),
    }


def upsert_subject_pack(cur: psycopg.Cursor[Any], pack: dict[str, Any]) -> None:
    sem_num = int(pack.get("semester") or pack["semester_number"])
    cur.execute("SELECT id FROM semesters WHERE semester_number = %s", (sem_num,))
    sem_row = cur.fetchone()
    if not sem_row:
        raise ValueError(f"Semester {sem_num} not found in DB.")
    semester_id = sem_row[0]

    code = pack["code"].strip()
    slug = pack["slug"].strip()
    title = pack["title"].strip()
    credits = float(pack.get("credits", 3))
    subject_kind = pack.get("subject_kind", "core")
    if subject_kind not in ALLOWED_SUBJECT_KINDS:
        subject_kind = "core"
    category = pack.get("category") or subject_kind
    summary = pack.get("summary") or f"{title} ({code})"

    cur.execute(
        "SELECT id FROM subjects WHERE semester_id = %s AND (code = %s OR slug = %s)",
        (semester_id, code, slug),
    )
    existing = cur.fetchone()
    if existing:
        subject_id = existing[0]
        cur.execute(
            """
            UPDATE subjects
            SET title = %s, summary = %s, credits = %s, category = %s,
                subject_kind = %s, status = 'approved', updated_at = now()
            WHERE id = %s
            """,
            (title, summary, credits, category, subject_kind, subject_id),
        )
    else:
        cur.execute(
            "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM subjects WHERE semester_id = %s",
            (semester_id,),
        )
        next_seq = int(cur.fetchone()[0])
        cur.execute(
            """
            INSERT INTO subjects (
              semester_id, code, slug, title, summary, credits, category,
              subject_kind, sequence_order, status, is_demo
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'approved', false)
            RETURNING id
            """,
            (semester_id, code, slug, title, summary, credits, category, subject_kind, next_seq),
        )
        subject_id = cur.fetchone()[0]

    for u_idx, unit in enumerate(pack["units"]):
        unit_number = int(unit["unit_number"])
        u_title = unit["title"].strip()
        u_summary = unit.get("summary") or u_title
        u_hours = float(unit.get("estimated_hours") or unit.get("lecture_hours") or 8)

        cur.execute(
            "SELECT id FROM units WHERE subject_id = %s AND unit_number = %s",
            (subject_id, unit_number),
        )
        u_existing = cur.fetchone()
        if u_existing:
            unit_id = u_existing[0]
            cur.execute(
                """
                UPDATE units
                SET title = %s, summary = %s, estimated_hours = %s,
                    status = 'approved', updated_at = now()
                WHERE id = %s
                """,
                (u_title, u_summary, u_hours, unit_id),
            )
        else:
            cur.execute(
                "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM units WHERE subject_id = %s",
                (subject_id,),
            )
            next_u_seq = int(cur.fetchone()[0])
            cur.execute(
                """
                INSERT INTO units (
                  subject_id, unit_number, title, summary, sequence_order,
                  estimated_hours, status, is_demo
                )
                VALUES (%s, %s, %s, %s, %s, %s, 'approved', false)
                RETURNING id
                """,
                (subject_id, unit_number, u_title, u_summary, next_u_seq, u_hours),
            )
            unit_id = cur.fetchone()[0]

        topic = unit.get("topic") or unit["topics"][0]
        t_slug = topic["slug"].strip()
        t_title = topic["title"].strip()
        t_summary = topic.get("summary") or u_summary
        t_mins = int(topic.get("estimated_minutes", 45))
        t_diff = topic.get("difficulty", "foundational")
        if t_diff not in ALLOWED_DIFFICULTIES:
            t_diff = "foundational"
        t_arch = topic.get("topic_archetype", "concept_theory")
        if t_arch not in ALLOWED_ARCHETYPES:
            t_arch = "concept_theory"

        cur.execute(
            "SELECT id FROM topics WHERE unit_id = %s AND slug = %s",
            (unit_id, t_slug),
        )
        t_existing = cur.fetchone()
        if t_existing:
            topic_id = t_existing[0]
            cur.execute(
                """
                UPDATE topics
                SET title = %s, summary = %s, estimated_minutes = %s,
                    difficulty = %s, topic_archetype = %s,
                    status = 'approved', updated_at = now()
                WHERE id = %s
                """,
                (t_title, t_summary, t_mins, t_diff, t_arch, topic_id),
            )
        else:
            cur.execute(
                "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM topics WHERE unit_id = %s AND parent_topic_id IS NULL",
                (unit_id,),
            )
            next_t_seq = int(cur.fetchone()[0])
            cur.execute(
                """
                INSERT INTO topics (
                  unit_id, slug, title, summary, sequence_order,
                  estimated_minutes, difficulty, canonical_key,
                  topic_archetype, status, is_demo
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'approved', false)
                RETURNING id
                """,
                (unit_id, t_slug, t_title, t_summary, next_t_seq, t_mins, t_diff, t_slug, t_arch),
            )
            topic_id = cur.fetchone()[0]

        # Idempotent block upsert keyed by (topic_id, pillar, content_kind, title).
        pillar_counters: dict[str, int] = {}
        for block in topic.get("blocks", []):
            validate_block(block, f"{code}/{t_slug}/{block.get('title')}")
            pillar = block["pillar"]
            kind = block["content_kind"]
            b_title = block["title"].strip()
            md = block.get("body_markdown")
            payload = block.get("payload_json") or {}

            cur.execute(
                """
                SELECT id FROM topic_content_blocks
                WHERE topic_id = %s AND pillar = %s AND content_kind = %s AND title = %s
                """,
                (topic_id, pillar, kind, b_title),
            )
            b_existing = cur.fetchone()
            if b_existing:
                cur.execute(
                    """
                    UPDATE topic_content_blocks
                    SET body_markdown = %s, payload_json = %s::jsonb,
                        origin_kind = 'authored', status = 'published', updated_at = now()
                    WHERE id = %s
                    """,
                    (md, json.dumps(payload, ensure_ascii=False), b_existing[0]),
                )
            else:
                if pillar not in pillar_counters:
                    cur.execute(
                        "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM topic_content_blocks WHERE topic_id = %s AND pillar = %s",
                        (topic_id, pillar),
                    )
                    pillar_counters[pillar] = int(cur.fetchone()[0])
                seq = pillar_counters[pillar]
                pillar_counters[pillar] += 1
                cur.execute(
                    """
                    INSERT INTO topic_content_blocks (
                      topic_id, pillar, content_kind, title, body_markdown,
                      payload_json, sequence_order, origin_kind, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, 'authored', 'published')
                    """,
                    (topic_id, pillar, kind, b_title, md, json.dumps(payload, ensure_ascii=False), seq),
                )

        # Idempotent question upsert keyed by (topic_id, code).
        cur.execute(
            "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM practice_questions WHERE topic_id = %s",
            (topic_id,),
        )
        next_q_seq = int(cur.fetchone()[0])
        for q in topic.get("questions") or topic.get("practice_questions") or []:
            validate_question(q, f"{code}/{t_slug}/{q.get('code')}")
            q_code = q["code"].strip()
            q_type = q.get("question_type", "mcq")
            q_prompt = q["prompt"].strip()
            q_opts = q["options"]
            q_idx = int(q["correct_option_index"])
            q_exp = q["explanation"].strip()
            q_diff = q.get("difficulty", "foundational")
            q_marks = int(q.get("marks", 1))

            cur.execute(
                "SELECT id FROM practice_questions WHERE topic_id = %s AND code = %s",
                (topic_id, q_code),
            )
            q_existing = cur.fetchone()
            if q_existing:
                cur.execute(
                    """
                    UPDATE practice_questions
                    SET question_type = %s, prompt = %s, options_json = %s::jsonb,
                        correct_option_index = %s, explanation = %s,
                        difficulty = %s, marks = %s,
                        origin_kind = 'authored', status = 'published', updated_at = now()
                    WHERE id = %s
                    """,
                    (q_type, q_prompt, json.dumps(q_opts, ensure_ascii=False), q_idx, q_exp, q_diff, q_marks, q_existing[0]),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO practice_questions (
                      topic_id, code, question_type, prompt, options_json,
                      correct_option_index, explanation, difficulty, sequence_order,
                      origin_kind, status, is_demo, marks
                    )
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, 'authored', 'published', false, %s)
                    """,
                    (topic_id, q_code, q_type, q_prompt, json.dumps(q_opts, ensure_ascii=False), q_idx, q_exp, q_diff, next_q_seq, q_marks),
                )
                next_q_seq += 1


def apply_backfill(cur: psycopg.Cursor[Any], backfill: dict[str, Any]) -> None:
    for entry in backfill.get("topics", []):
        slug = entry["slug"].strip()
        cur.execute("SELECT id FROM topics WHERE slug = %s", (slug,))
        t_row = cur.fetchone()
        if not t_row:
            print(f"WARNING: backfill topic slug not found: {slug}", file=sys.stderr)
            continue
        topic_id = t_row[0]

        for block in entry.get("add_blocks", []):
            validate_block(block, f"backfill/{slug}/{block.get('title')}")
            pillar = block["pillar"]
            kind = block["content_kind"]
            b_title = block["title"].strip()
            md = block.get("body_markdown")
            payload = block.get("payload_json") or {}

            cur.execute(
                """
                SELECT id FROM topic_content_blocks
                WHERE topic_id = %s AND pillar = %s AND content_kind = %s AND title = %s
                """,
                (topic_id, pillar, kind, b_title),
            )
            if cur.fetchone():
                continue
            cur.execute(
                "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM topic_content_blocks WHERE topic_id = %s AND pillar = %s",
                (topic_id, pillar),
            )
            seq = int(cur.fetchone()[0])
            cur.execute(
                """
                INSERT INTO topic_content_blocks (
                  topic_id, pillar, content_kind, title, body_markdown,
                  payload_json, sequence_order, origin_kind, status
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, 'authored', 'published')
                """,
                (topic_id, pillar, kind, b_title, md, json.dumps(payload, ensure_ascii=False), seq),
            )

        cur.execute(
            "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM practice_questions WHERE topic_id = %s",
            (topic_id,),
        )
        next_q_seq = int(cur.fetchone()[0])
        for q in entry.get("add_questions", []):
            validate_question(q, f"backfill/{slug}/{q.get('code')}")
            q_code = q["code"].strip()
            cur.execute(
                "SELECT id FROM practice_questions WHERE topic_id = %s AND code = %s",
                (topic_id, q_code),
            )
            if cur.fetchone():
                continue
            cur.execute(
                """
                INSERT INTO practice_questions (
                  topic_id, code, question_type, prompt, options_json,
                  correct_option_index, explanation, difficulty, sequence_order,
                  origin_kind, status, is_demo, marks
                )
                VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, 'authored', 'published', false, %s)
                """,
                (
                    topic_id,
                    q_code,
                    q.get("question_type", "mcq"),
                    q["prompt"].strip(),
                    json.dumps(q["options"], ensure_ascii=False),
                    int(q["correct_option_index"]),
                    q["explanation"].strip(),
                    q.get("difficulty", "foundational"),
                    next_q_seq,
                    int(q.get("marks", 1)),
                ),
            )
            next_q_seq += 1


def main() -> int:
    parser = argparse.ArgumentParser(description="KIKIZA Sprint 8B idempotent curriculum expander")
    parser.add_argument("--pack-dir", type=Path, default=DEFAULT_PACK_DIR)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    subjects_dir = args.pack_dir / "subjects"
    backfill_file = args.pack_dir / "existing_backfill" / "backfill.json"

    subject_files = sorted(subjects_dir.glob("*.json")) if subjects_dir.exists() else []
    if not subject_files and not backfill_file.exists():
        print(f"ERROR: No JSON packs found under {args.pack_dir}", file=sys.stderr)
        return 1

    db_url = load_database_url()
    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            before = get_counts(cur)
            print(f"BEFORE: {json.dumps(before)}")

            for sf in subject_files:
                pack = json.loads(sf.read_text(encoding="utf-8"))
                upsert_subject_pack(cur, pack)
                sem_label = pack.get("semester") or pack.get("semester_number")
                print(f"  UPSERTED subject {pack['code']} (Sem {sem_label}, {len(pack['units'])} units)")

            if backfill_file.exists():
                backfill = json.loads(backfill_file.read_text(encoding="utf-8"))
                apply_backfill(cur, backfill)
                print(f"  APPLIED backfill ({len(backfill.get('topics', []))} topics)")

            after = get_counts(cur)
            print(f"AFTER:  {json.dumps(after)}")

            if args.dry_run:
                conn.rollback()
                print("DRY_RUN: rolled back cleanly.")
            else:
                conn.commit()
                print("COMMITTED successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
