"""Idempotently populate granular individual topics inside each kikiza_v6 unit.

Each existing unit root topic (parent_topic_id IS NULL) is preserved untouched
so zero URLs, progress records, or practice questions break. Real authored
sections (`## ` headings inside learn/explanation blocks, or distinct
explanation blocks) become clean approved child topics (`parent_topic_id = root.id`)
with their own structured notes and inherited unit diagram/cheat-sheet context.

Usage (from D:\\KIKIZA\\apps\\api):
    uv run python scripts/ensure_unit_topics.py --db-url postgresql://... --dry-run
    uv run python scripts/ensure_unit_topics.py --db-url postgresql://...
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from typing import Any

import psycopg
from psycopg.rows import dict_row

SKIP_HEADINGS = {
    "references",
    "further reading",
    "bibliography",
    "summary",
    "conclusion",
}
GENERIC_TITLES = re.compile(
    r"^(core explanation|section\s*\d+|overview|notes|part\s*\d+)$", re.IGNORECASE
)
H2_SPLIT_RE = re.compile(r"(?m)^##\s+(.+?)\s*$")
SLUG_BAD_RE = re.compile(r"[^a-z0-9]+")


def slugify(text: str, max_len: int = 44) -> str:
    s = SLUG_BAD_RE.sub("-", text.lower()).strip("-")
    if len(s) > max_len:
        s = s[:max_len].rstrip("-")
    return s or "topic"


def clean_title_from_body(body: str, fallback: str) -> str:
    """Derive a clean human topic title from the opening line of a markdown block."""
    for raw in body.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = re.match(r"^#{1,4}\s+(.+)$", line)
        if m:
            candidate = m.group(1).strip().strip("*`")
            if candidate and not GENERIC_TITLES.match(candidate):
                return candidate[:90]
            continue
        # Remove leading bullets/bold markers and take up to first colon/period
        cleaned = re.sub(r"^[-*•]\s+", "", line)
        cleaned = cleaned.replace("**", "").replace("*", "").replace("`", "")
        if ":" in cleaned and 8 <= len(cleaned.split(":", 1)[0]) <= 58:
            return cleaned.split(":", 1)[0].strip()
        # Take first ~7 words cleanly
        words = cleaned.split()
        if len(words) >= 3:
            snippet = " ".join(words[:7]).rstrip(".,;:")
            if len(snippet) > 64:
                snippet = snippet[:64].rsplit(" ", 1)[0]
            return snippet
    return fallback


def split_h2_sections(body: str) -> list[tuple[str, str]]:
    matches = list(H2_SPLIT_RE.finditer(body))
    if len(matches) < 2:
        return []
    sections: list[tuple[str, str]] = []
    for idx, m in enumerate(matches):
        heading = m.group(1).strip().strip("*`")
        if heading.lower() in SKIP_HEADINGS:
            continue
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        sec_body = body[start:end].strip()
        if len(sec_body) < 80:
            continue
        sections.append((heading, sec_body))
    return sections


def extract_unit_topics(
    root_slug: str,
    root_title: str,
    learn_blocks: list[dict[str, Any]],
) -> list[tuple[str, str, str]]:
    """Return list of (title, body_markdown, slug_suffix) for a unit."""
    if root_slug in {"ec-6-workspace", "proj4146-workspace"}:
        return []

    candidates: list[tuple[str, str]] = []

    # Case 1: Single rich explanation block with multiple ## headings
    if len(learn_blocks) == 1:
        body = (learn_blocks[0]["body_markdown"] or "").strip()
        h2_sections = split_h2_sections(body)
        for heading, sec_body in h2_sections:
            candidates.append((heading[:90], sec_body))
    elif len(learn_blocks) >= 2:
        # First check if the first block itself has multiple ## headings and the others are short
        first_body = (learn_blocks[0]["body_markdown"] or "").strip()
        h2_first = split_h2_sections(first_body)
        seen_bodies: set[str] = set()
        if len(h2_first) >= 2 and all(
            len((b["body_markdown"] or "").strip()) < 1500 for b in learn_blocks[1:]
        ):
            for heading, sec_body in h2_first:
                candidates.append((heading[:90], sec_body))
        else:
            for idx, b in enumerate(learn_blocks):
                body = (b["body_markdown"] or "").strip()
                if len(body) < 80:
                    continue
                sig = hashlib.sha1(body[:240].encode("utf-8")).hexdigest()
                if sig in seen_bodies:
                    continue
                seen_bodies.add(sig)
                raw_title = (b["title"] or "").strip()
                if not raw_title or GENERIC_TITLES.match(raw_title):
                    title = clean_title_from_body(body, f"{root_title} — Part {idx + 1}")
                else:
                    title = raw_title[:90]
                candidates.append((title, body))

    # Deduplicate titles & cap at 6 focused individual topics per unit
    deduped: list[tuple[str, str, str]] = []
    used_slugs: set[str] = set()
    used_titles: set[str] = set()
    for idx, (title, body) in enumerate(candidates):
        if len(deduped) >= 6:
            break
        title = re.sub(r"^\d+[\.)]\s+", "", title).strip()
        if not title:
            continue
        key = title.lower().strip()
        if key in used_titles:
            continue
        used_titles.add(key)
        sfx = slugify(title)
        if sfx in used_slugs:
            sfx = f"{sfx}-{idx + 1}"
        used_slugs.add(sfx)
        summary = re.sub(r"\s+", " ", re.sub(r"[#*`]", "", body)).strip()[:180]
        if len(summary) == 180:
            summary = summary.rsplit(" ", 1)[0] + "..."
        deduped.append((title, f"## {title}\n\n{body}", f"{sfx}|{summary}"))

    return deduped


def load_default_v6_db_url() -> str:
    env_url = os.environ.get("KIKIZA_V6_DB_URL") or os.environ.get("DATABASE_URL")
    if not env_url and os.path.exists(".env"):
        with open(".env", encoding="utf-8") as f:
            for line in f:
                if line.startswith("DATABASE_URL="):
                    env_url = line.split("=", 1)[1].strip().strip('"').strip("'")
                    break
    if not env_url:
        raise SystemExit("Set KIKIZA_V6_DB_URL or DATABASE_URL (or pass --db-url).")
    env_url = env_url.replace("+psycopg", "")
    return re.sub(r"/[^/?]+(\?|$)", r"/kikiza_v6\1", env_url)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db-url", default="")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    db_url = args.db_url or load_default_v6_db_url()

    created_topics = 0
    created_blocks = 0
    skipped_existing = 0
    units_enriched = 0

    with psycopg.connect(db_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT count(*) AS total_topics,
                       count(*) FILTER (WHERE parent_topic_id IS NULL) AS roots,
                       count(*) FILTER (WHERE parent_topic_id IS NOT NULL) AS children
                FROM topics
                """
            )
            before = cur.fetchone()
            print(f"BEFORE: {before}")

            cur.execute(
                """
                SELECT t.id, t.unit_id, t.slug, t.title, t.difficulty, t.topic_archetype, t.is_demo
                FROM topics t
                JOIN units u ON u.id = t.unit_id
                JOIN subjects s ON s.id = u.subject_id
                WHERE t.parent_topic_id IS NULL
                ORDER BY s.code, u.unit_number, t.sequence_order
                """
            )
            roots = cur.fetchall()

            for root in roots:
                # Check existing child topics for idempotency
                cur.execute(
                    "SELECT count(*) AS cnt FROM topics WHERE parent_topic_id = %s",
                    (root["id"],),
                )
                existing_children = cur.fetchone()["cnt"]
                if existing_children > 0:
                    skipped_existing += 1
                    continue

                cur.execute(
                    """
                    SELECT pillar, content_kind, title, body_markdown, payload_json, sequence_order
                    FROM topic_content_blocks
                    WHERE topic_id = %s AND status = 'published'
                    ORDER BY pillar, sequence_order
                    """,
                    (root["id"],),
                )
                all_blocks = cur.fetchall()
                learn_blocks = [
                    b
                    for b in all_blocks
                    if b["pillar"] == "learn" and b["content_kind"] == "explanation"
                ]
                diagram_blocks = [
                    b
                    for b in all_blocks
                    if b["pillar"] == "visualize" and b["content_kind"] == "diagram_spec"
                ]
                cheat_blocks = [
                    b
                    for b in all_blocks
                    if b["pillar"] == "revise" and b["content_kind"] == "cheat_sheet"
                ]

                extracted = extract_unit_topics(root["slug"], root["title"], learn_blocks)
                if not extracted:
                    continue

                units_enriched += 1
                if args.dry_run and units_enriched <= 5:
                    print(
                        f"  [DRY-RUN] {root['slug']} -> {len(extracted)} topics: "
                        + ", ".join(t[0] for t in extracted)
                    )

                for seq, (title, body_md, meta) in enumerate(extracted):
                    sfx, summary = meta.split("|", 1)
                    child_slug = f"{root['slug']}--{sfx}"
                    est_min = 18
                    if args.dry_run:
                        created_topics += 1
                        continue

                    cur.execute(
                        """
                        INSERT INTO topics (
                            unit_id, parent_topic_id, slug, title, summary,
                            sequence_order, estimated_minutes, difficulty,
                            topic_archetype, status, is_demo
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'approved', %s)
                        ON CONFLICT (unit_id, slug) DO NOTHING
                        RETURNING id
                        """,
                        (
                            root["unit_id"],
                            root["id"],
                            child_slug,
                            title,
                            summary,
                            seq,
                            est_min,
                            root["difficulty"],
                            root["topic_archetype"],
                            root["is_demo"],
                        ),
                    )
                    inserted = cur.fetchone()
                    if not inserted:
                        continue
                    child_id = inserted["id"]
                    created_topics += 1

                    # Core explanation block
                    cur.execute(
                        """
                        INSERT INTO topic_content_blocks (
                            topic_id, pillar, content_kind, title, body_markdown,
                            payload_json, sequence_order, origin_kind, status
                        )
                        VALUES (%s, 'learn', 'explanation', %s, %s, '{}'::jsonb, 0, 'authored', 'published')
                        ON CONFLICT (topic_id, pillar, sequence_order) DO NOTHING
                        """,
                        (child_id, title, body_md),
                    )
                    created_blocks += cur.rowcount

                    # Attach unit's diagram_spec if present so Mermaid renders on the topic
                    if diagram_blocks:
                        db_row = diagram_blocks[0]
                        cur.execute(
                            """
                            INSERT INTO topic_content_blocks (
                                topic_id, pillar, content_kind, title, body_markdown,
                                payload_json, sequence_order, origin_kind, status
                            )
                            VALUES (%s, 'visualize', 'diagram_spec', %s, %s, %s::jsonb, 0, 'authored', 'published')
                            ON CONFLICT (topic_id, pillar, sequence_order) DO NOTHING
                            """,
                            (
                                child_id,
                                db_row["title"],
                                db_row["body_markdown"],
                                json.dumps(db_row["payload_json"] or {}),
                            ),
                        )
                        created_blocks += cur.rowcount

                    # Attach unit cheat_sheet for quick revision tab
                    if cheat_blocks:
                        cb_row = cheat_blocks[0]
                        cur.execute(
                            """
                            INSERT INTO topic_content_blocks (
                                topic_id, pillar, content_kind, title, body_markdown,
                                payload_json, sequence_order, origin_kind, status
                            )
                            VALUES (%s, 'revise', 'cheat_sheet', %s, %s, %s::jsonb, 0, 'authored', 'published')
                            ON CONFLICT (topic_id, pillar, sequence_order) DO NOTHING
                            """,
                            (
                                child_id,
                                cb_row["title"],
                                cb_row["body_markdown"],
                                json.dumps(cb_row["payload_json"] or {}),
                            ),
                        )
                        created_blocks += cur.rowcount

            if args.dry_run:
                conn.rollback()
                print(
                    f"DRY-RUN SUMMARY: units_to_enrich={units_enriched}, "
                    f"would_create_topics={created_topics}, skipped_existing={skipped_existing}"
                )
            else:
                conn.commit()
                cur.execute(
                    """
                    SELECT count(*) AS total_topics,
                           count(*) FILTER (WHERE parent_topic_id IS NULL) AS roots,
                           count(*) FILTER (WHERE parent_topic_id IS NOT NULL) AS children
                    FROM topics
                    """
                )
                after = cur.fetchone()
                print(
                    f"APPLIED: units_enriched={units_enriched}, created_topics={created_topics}, "
                    f"created_blocks={created_blocks}, skipped_existing={skipped_existing}"
                )
                print(f"AFTER: {after}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
