"""Zero-omission curriculum completeness validator & traceability matrix generator.

Evaluates a declarative YAML curriculum pack against an IMMUTABLE expected-curriculum
manifest across five independent release-gate dimensions:
  A. Structural completeness   (every expected semester/subject/unit/topic/subtopic/concept/lab)
  B. Learning completeness     (original non-empty explanations, no placeholder stubs)
  C. Activity completeness     (practice, coding, visualization, assessment, or lab mappings)
  D. Quality completeness      (valid review/status, zero ai_draft published, zero duplicate codes)
  E. Publication completeness  (student-visible published status across active pack)

Expected counts ALWAYS come from the immutable manifest — NEVER from the imported DB.
Exits with status code 1 whenever ANY required entry fails ANY gate.
"""

from __future__ import annotations

import argparse
import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import yaml

from kikiza_api.modules.curriculum.pack import LoadedPack, PackTopic, load_pack

MIN_EXPLANATION_CHARS = 80
PLACEHOLDER_PATTERNS = (
    re.compile(r"\bTODO\b", re.IGNORECASE),
    re.compile(r"\bTBD\b", re.IGNORECASE),
    re.compile(r"\blorem ipsum\b", re.IGNORECASE),
    re.compile(r"\bsynthetic placeholder\b", re.IGNORECASE),
    re.compile(r"\bplaceholder unit\b", re.IGNORECASE),
    re.compile(r"\bplaceholder topic\b", re.IGNORECASE),
    re.compile(r"\bawaiting authorized\b", re.IGNORECASE),
)

_APPROVED_STATUSES = frozenset({"approved"})
_PUBLISHED_BLOCK_STATUSES = frozenset({"published"})


@dataclass(frozen=True)
class TraceabilityFailure:
    dimension: str  # structural | learning | activity | quality | publication
    location: str  # e.g. sem-1/CS101/unit-1/topic-slug/concept-id
    source_id: str
    reason: str


@dataclass
class TraceabilityRow:
    source_id: str
    entry_kind: str  # semester | subject | unit | topic | subtopic | concept | lab_component
    location: str
    matched_slug: str | None
    structural_ok: bool
    learning_ok: bool
    activity_ok: bool
    quality_ok: bool
    publication_ok: bool
    notes: list[str] = field(default_factory=list)


@dataclass
class DimensionScore:
    passed: int
    total: int

    @property
    def pct(self) -> float:
        return 100.0 if self.total == 0 else round((self.passed / self.total) * 100.0, 2)


@dataclass
class CompletenessReport:
    manifest_id: str
    pack_version_code: str
    pack_is_demo: bool
    manifest_is_demo: bool
    gate_passed: bool
    expected_counts: dict[str, int]
    found_counts: dict[str, int]
    dimensions: dict[str, dict[str, Any]]
    failures: list[TraceabilityFailure]
    traceability: list[TraceabilityRow]


def _has_placeholder(text: str) -> str | None:
    for pat in PLACEHOLDER_PATTERNS:
        m = pat.search(text)
        if m:
            return m.group(0)
    return None


def _index_pack(pack: LoadedPack) -> dict[str, Any]:
    semesters_by_num = {s.semester_number: s for s in pack.semesters}
    subjects_by_code: dict[str, tuple[int, Any]] = {}
    subjects_by_slug: dict[str, tuple[int, Any]] = {}
    units_by_key: dict[tuple[str, int], Any] = {}
    topics_by_slug: dict[str, PackTopic] = {}
    subtopics_by_slug: dict[str, Any] = {}
    duplicate_ids: list[str] = []
    seen_q_codes: set[str] = set()
    dup_q_codes: list[str] = []

    for sem in pack.semesters:
        for subj in sem.subjects:
            if subj.code in subjects_by_code:
                duplicate_ids.append(f"subject.code:{subj.code}")
            if subj.slug in subjects_by_slug:
                duplicate_ids.append(f"subject.slug:{subj.slug}")
            subjects_by_code[subj.code] = (sem.semester_number, subj)
            subjects_by_slug[subj.slug] = (sem.semester_number, subj)
            for unit in subj.units:
                ukey = (subj.code, unit.unit_number)
                if ukey in units_by_key:
                    duplicate_ids.append(f"unit:{subj.code}#{unit.unit_number}")
                units_by_key[ukey] = unit
                for topic in unit.topics:
                    if topic.slug in topics_by_slug:
                        duplicate_ids.append(f"topic.slug:{topic.slug}")
                    topics_by_slug[topic.slug] = topic
                    for q in topic.questions:
                        if q.code in seen_q_codes:
                            dup_q_codes.append(q.code)
                        seen_q_codes.add(q.code)
                    for sub in topic.subtopics:
                        if sub.slug in subtopics_by_slug:
                            duplicate_ids.append(f"subtopic.slug:{sub.slug}")
                        subtopics_by_slug[sub.slug] = sub
                        for q in sub.questions:
                            if q.code in seen_q_codes:
                                dup_q_codes.append(q.code)
                            seen_q_codes.add(q.code)

    return {
        "semesters_by_num": semesters_by_num,
        "subjects_by_code": subjects_by_code,
        "subjects_by_slug": subjects_by_slug,
        "units_by_key": units_by_key,
        "topics_by_slug": topics_by_slug,
        "subtopics_by_slug": subtopics_by_slug,
        "duplicate_ids": duplicate_ids,
        "dup_q_codes": dup_q_codes,
    }


def _eval_content_learning_and_quality(
    *,
    blocks: list[Any],
    questions: list[Any],
    entity_status: str,
    requires_practice: bool,
    requires_viz: bool,
    requires_coding: bool,
    location: str,
    source_id: str,
    failures: list[TraceabilityFailure],
) -> tuple[bool, bool, bool, bool]:
    learning_ok = True
    activity_ok = True
    quality_ok = True
    pub_ok = True

    learn_blocks = [b for b in blocks if b.pillar == "learn"]
    published_learn = [b for b in learn_blocks if b.status in _PUBLISHED_BLOCK_STATUSES]
    combined_md = "\n".join((b.body_markdown or "").strip() for b in published_learn)

    if len(combined_md) < MIN_EXPLANATION_CHARS:
        learning_ok = False
        failures.append(
            TraceabilityFailure(
                "learning",
                location,
                source_id,
                f"Explanation too short ({len(combined_md)} chars < {MIN_EXPLANATION_CHARS})",
            )
        )

    hit = _has_placeholder(combined_md)
    if hit is not None:
        learning_ok = False
        failures.append(
            TraceabilityFailure(
                "learning",
                location,
                source_id,
                f"Placeholder phrase detected in explanation: {hit!r}",
            )
        )

    if requires_practice and not questions:
        activity_ok = False
        failures.append(
            TraceabilityFailure(
                "activity",
                location,
                source_id,
                "Required practice questions missing",
            )
        )

    pillars = {b.pillar for b in blocks if b.status in _PUBLISHED_BLOCK_STATUSES}
    if requires_viz and "visualize" not in pillars:
        activity_ok = False
        failures.append(
            TraceabilityFailure(
                "activity",
                location,
                source_id,
                "Required visualization block missing",
            )
        )
    if requires_coding and "kikiza_live" not in pillars:
        activity_ok = False
        failures.append(
            TraceabilityFailure(
                "activity",
                location,
                source_id,
                "Required coding/kikiza_live block missing",
            )
        )

    for b in blocks:
        if b.origin_kind == "ai_draft" and b.status in _PUBLISHED_BLOCK_STATUSES:
            quality_ok = False
            failures.append(
                TraceabilityFailure(
                    "quality",
                    location,
                    source_id,
                    f"Unreviewed ai_draft block published: {b.title!r}",
                )
            )
    for q in questions:
        if q.origin_kind == "ai_draft" and q.status in _PUBLISHED_BLOCK_STATUSES:
            quality_ok = False
            failures.append(
                TraceabilityFailure(
                    "quality",
                    location,
                    source_id,
                    f"Unreviewed ai_draft question published: {q.code!r}",
                )
            )
        if q.correct_option_index >= len(q.options):
            quality_ok = False
            failures.append(
                TraceabilityFailure(
                    "quality",
                    location,
                    source_id,
                    f"Question {q.code!r} correct_option_index out of bounds",
                )
            )

    if entity_status not in _APPROVED_STATUSES:
        pub_ok = False
        failures.append(
            TraceabilityFailure(
                "publication",
                location,
                source_id,
                f"Entity status is {entity_status!r} (expected 'approved')",
            )
        )
    if not published_learn:
        pub_ok = False
        failures.append(
            TraceabilityFailure(
                "publication",
                location,
                source_id,
                "No published learn content block available to students",
            )
        )

    return learning_ok, activity_ok, quality_ok, pub_ok


def evaluate_completeness(manifest: dict[str, Any], pack: LoadedPack) -> CompletenessReport:
    idx = _index_pack(pack)
    failures: list[TraceabilityFailure] = []
    rows: list[TraceabilityRow] = []

    manifest_ids_seen: set[str] = set()

    def _track_id(mid: str, loc: str) -> None:
        if mid in manifest_ids_seen:
            failures.append(
                TraceabilityFailure("quality", loc, mid, f"Duplicate manifest ID: {mid}")
            )
        manifest_ids_seen.add(mid)

    for dup in idx["duplicate_ids"]:
        failures.append(
            TraceabilityFailure("quality", "pack", dup, f"Duplicate pack identifier: {dup}")
        )
    for dq in idx["dup_q_codes"]:
        failures.append(
            TraceabilityFailure("quality", "pack", dq, f"Duplicate question code in pack: {dq}")
        )

    if not manifest.get("is_demo") and pack.manifest.is_demo:
        failures.append(
            TraceabilityFailure(
                "publication",
                "manifest",
                str(manifest.get("manifest_id", "unknown")),
                "Synthetic demo curriculum pack cannot satisfy a non-demo official manifest",
            )
        )

    exp_counts = {
        "semesters": 0,
        "subjects": 0,
        "units": 0,
        "topics": 0,
        "subtopics": 0,
        "concepts": 0,
        "lab_components": 0,
    }
    found_counts = dict.fromkeys(exp_counts, 0)

    dim_struct = DimensionScore(0, 0)
    dim_learn = DimensionScore(0, 0)
    dim_act = DimensionScore(0, 0)
    dim_qual = DimensionScore(0, 0)
    dim_pub = DimensionScore(0, 0)

    def _record(row: TraceabilityRow, check_content: bool) -> None:
        rows.append(row)
        dim_struct.total += 1
        if row.structural_ok:
            dim_struct.passed += 1
        if check_content:
            dim_learn.total += 1
            dim_act.total += 1
            dim_qual.total += 1
            dim_pub.total += 1
            if row.learning_ok:
                dim_learn.passed += 1
            if row.activity_ok:
                dim_act.passed += 1
            if row.quality_ok:
                dim_qual.passed += 1
            if row.publication_ok:
                dim_pub.passed += 1

    for msem in manifest.get("semesters", []):
        exp_counts["semesters"] += 1
        sem_num = int(msem["semester_number"])
        sem_loc = f"sem-{sem_num}"
        _track_id(msem["id"], sem_loc)
        psem = idx["semesters_by_num"].get(sem_num)
        sem_ok = psem is not None
        if sem_ok:
            found_counts["semesters"] += 1
        else:
            failures.append(
                TraceabilityFailure(
                    "structural", sem_loc, msem["id"], f"Missing Semester {sem_num}"
                )
            )
        _record(
            TraceabilityRow(
                source_id=msem["id"],
                entry_kind="semester",
                location=sem_loc,
                matched_slug=str(sem_num) if sem_ok else None,
                structural_ok=sem_ok,
                learning_ok=sem_ok,
                activity_ok=sem_ok,
                quality_ok=sem_ok,
                publication_ok=sem_ok,
            ),
            check_content=False,
        )

        for msubj in msem.get("subjects", []):
            exp_counts["subjects"] += 1
            subj_code = msubj["code"]
            subj_loc = f"{sem_loc}/{subj_code}"
            _track_id(msubj["id"], subj_loc)
            found_pair = idx["subjects_by_code"].get(subj_code)
            subj_ok = found_pair is not None and found_pair[0] == sem_num
            if subj_ok:
                found_counts["subjects"] += 1
            else:
                failures.append(
                    TraceabilityFailure(
                        "structural",
                        subj_loc,
                        msubj["id"],
                        f"Missing subject {subj_code!r} in Semester {sem_num}",
                    )
                )
            subj_pub = bool(
                subj_ok and found_pair is not None and found_pair[1].status == "approved"
            )
            _record(
                TraceabilityRow(
                    source_id=msubj["id"],
                    entry_kind="subject",
                    location=subj_loc,
                    matched_slug=found_pair[1].slug if (subj_ok and found_pair) else None,
                    structural_ok=subj_ok,
                    learning_ok=subj_ok,
                    activity_ok=subj_ok,
                    quality_ok=subj_ok,
                    publication_ok=subj_pub,
                ),
                check_content=False,
            )

            for munit in msubj.get("units", []):
                exp_counts["units"] += 1
                unit_num = int(munit["unit_number"])
                unit_loc = f"{subj_loc}/unit-{unit_num}"
                _track_id(munit["id"], unit_loc)
                punit = idx["units_by_key"].get((subj_code, unit_num))
                unit_ok = punit is not None
                if unit_ok:
                    found_counts["units"] += 1
                else:
                    failures.append(
                        TraceabilityFailure(
                            "structural",
                            unit_loc,
                            munit["id"],
                            f"Missing Unit {unit_num} in {subj_code}",
                        )
                    )
                _record(
                    TraceabilityRow(
                        source_id=munit["id"],
                        entry_kind="unit",
                        location=unit_loc,
                        matched_slug=f"unit-{unit_num}" if unit_ok else None,
                        structural_ok=unit_ok,
                        learning_ok=unit_ok,
                        activity_ok=unit_ok,
                        quality_ok=unit_ok,
                        publication_ok=bool(unit_ok and punit.status == "approved"),
                    ),
                    check_content=False,
                )

                for mtopic in munit.get("topics", []):
                    exp_counts["topics"] += 1
                    tslug = mtopic["slug"]
                    tloc = f"{unit_loc}/{tslug}"
                    _track_id(mtopic["id"], tloc)
                    ptopic = idx["topics_by_slug"].get(tslug)
                    if ptopic is None:
                        failures.append(
                            TraceabilityFailure(
                                "structural",
                                tloc,
                                mtopic["id"],
                                f"Missing topic {tslug!r}",
                            )
                        )
                        _record(
                            TraceabilityRow(
                                mtopic["id"],
                                "topic",
                                tloc,
                                None,
                                False,
                                False,
                                False,
                                False,
                                False,
                            ),
                            check_content=True,
                        )
                        for mconcept in mtopic.get("concepts", []):
                            exp_counts["concepts"] += 1
                            cloc = f"{tloc}/{mconcept['slug']}"
                            _track_id(mconcept["id"], cloc)
                            _record(
                                TraceabilityRow(
                                    mconcept["id"],
                                    "concept",
                                    cloc,
                                    None,
                                    False,
                                    False,
                                    False,
                                    False,
                                    False,
                                ),
                                check_content=not bool(mconcept.get("unspecified_in_source")),
                            )
                        for msub in mtopic.get("subtopics", []):
                            exp_counts["subtopics"] += 1
                            sloc = f"{tloc}/{msub['slug']}"
                            _track_id(msub["id"], sloc)
                            _record(
                                TraceabilityRow(
                                    msub["id"],
                                    "subtopic",
                                    sloc,
                                    None,
                                    False,
                                    False,
                                    False,
                                    False,
                                    False,
                                ),
                                check_content=True,
                            )
                        continue
                    found_counts["topics"] += 1
                    l_ok, a_ok, q_ok, p_ok = _eval_content_learning_and_quality(
                        blocks=ptopic.content_blocks,
                        questions=ptopic.questions,
                        entity_status=ptopic.status,
                        requires_practice=True,
                        requires_viz=False,
                        requires_coding=False,
                        location=tloc,
                        source_id=mtopic["id"],
                        failures=failures,
                    )
                    _record(
                        TraceabilityRow(
                            mtopic["id"],
                            "topic",
                            tloc,
                            tslug,
                            True,
                            l_ok,
                            a_ok,
                            q_ok,
                            p_ok,
                        ),
                        check_content=True,
                    )

                    for mconcept in mtopic.get("concepts", []):
                        exp_counts["concepts"] += 1
                        cloc = f"{tloc}/{mconcept['slug']}"
                        _track_id(mconcept["id"], cloc)
                        # Concept maps to matching subtopic slug OR parent topic when unspecified.
                        c_target = idx["subtopics_by_slug"].get(mconcept["slug"]) or ptopic
                        if mconcept.get("unspecified_in_source"):
                            found_counts["concepts"] += 1
                            _record(
                                TraceabilityRow(
                                    mconcept["id"],
                                    "concept",
                                    cloc,
                                    c_target.slug,
                                    True,
                                    True,
                                    True,
                                    True,
                                    True,
                                    ["unspecified_in_source"],
                                ),
                                check_content=False,
                            )
                            continue
                        if c_target is ptopic and mconcept["slug"] not in idx["subtopics_by_slug"]:
                            failures.append(
                                TraceabilityFailure(
                                    "structural",
                                    cloc,
                                    mconcept["id"],
                                    f"Concept {mconcept['slug']!r} not represented as subtopic",
                                )
                            )
                            _record(
                                TraceabilityRow(
                                    mconcept["id"],
                                    "concept",
                                    cloc,
                                    None,
                                    False,
                                    False,
                                    False,
                                    False,
                                    False,
                                ),
                                check_content=True,
                            )
                            continue
                        found_counts["concepts"] += 1
                        cl, ca, cq, cp = _eval_content_learning_and_quality(
                            blocks=c_target.content_blocks,
                            questions=c_target.questions,
                            entity_status=c_target.status,
                            requires_practice=bool(mconcept.get("requires_practice", True)),
                            requires_viz=bool(mconcept.get("requires_visualization", False)),
                            requires_coding=bool(mconcept.get("requires_coding", False)),
                            location=cloc,
                            source_id=mconcept["id"],
                            failures=failures,
                        )
                        _record(
                            TraceabilityRow(
                                mconcept["id"], "concept", cloc, c_target.slug, True, cl, ca, cq, cp
                            ),
                            check_content=True,
                        )

                    for msub in mtopic.get("subtopics", []):
                        exp_counts["subtopics"] += 1
                        sslug = msub["slug"]
                        sloc = f"{tloc}/{sslug}"
                        _track_id(msub["id"], sloc)
                        psub = idx["subtopics_by_slug"].get(sslug)
                        if psub is None:
                            failures.append(
                                TraceabilityFailure(
                                    "structural",
                                    sloc,
                                    msub["id"],
                                    f"Missing subtopic {sslug!r}",
                                )
                            )
                            _record(
                                TraceabilityRow(
                                    msub["id"],
                                    "subtopic",
                                    sloc,
                                    None,
                                    False,
                                    False,
                                    False,
                                    False,
                                    False,
                                ),
                                check_content=True,
                            )
                            continue
                        found_counts["subtopics"] += 1
                        sl, sa, sq, sp = _eval_content_learning_and_quality(
                            blocks=psub.content_blocks,
                            questions=psub.questions,
                            entity_status=psub.status,
                            requires_practice=False,
                            requires_viz=False,
                            requires_coding=False,
                            location=sloc,
                            source_id=msub["id"],
                            failures=failures,
                        )
                        _record(
                            TraceabilityRow(
                                msub["id"], "subtopic", sloc, sslug, True, sl, sa, sq, sp
                            ),
                            check_content=True,
                        )

            for mlab in msubj.get("lab_components", []):
                exp_counts["lab_components"] += 1
                lslug = mlab["slug"]
                lloc = f"{subj_loc}/lab/{lslug}"
                _track_id(mlab["id"], lloc)
                plab = idx["topics_by_slug"].get(lslug)
                if plab is None:
                    failures.append(
                        TraceabilityFailure(
                            "structural",
                            lloc,
                            mlab["id"],
                            f"Missing lab component {lslug!r}",
                        )
                    )
                    _record(
                        TraceabilityRow(
                            mlab["id"],
                            "lab_component",
                            lloc,
                            None,
                            False,
                            False,
                            False,
                            False,
                            False,
                        ),
                        check_content=True,
                    )
                    continue
                found_counts["lab_components"] += 1
                ll, la, lq, lp = _eval_content_learning_and_quality(
                    blocks=plab.content_blocks,
                    questions=plab.questions,
                    entity_status=plab.status,
                    requires_practice=False,
                    requires_viz=bool(mlab.get("requires_simulation", False)),
                    requires_coding=bool(mlab.get("requires_coding", False)),
                    location=lloc,
                    source_id=mlab["id"],
                    failures=failures,
                )
                _record(
                    TraceabilityRow(mlab["id"], "lab_component", lloc, lslug, True, ll, la, lq, lp),
                    check_content=True,
                )

    dimensions = {
        "structural": {
            "passed": dim_struct.passed,
            "total": dim_struct.total,
            "pct": dim_struct.pct,
        },
        "learning": {"passed": dim_learn.passed, "total": dim_learn.total, "pct": dim_learn.pct},
        "activity": {"passed": dim_act.passed, "total": dim_act.total, "pct": dim_act.pct},
        "quality": {"passed": dim_qual.passed, "total": dim_qual.total, "pct": dim_qual.pct},
        "publication": {"passed": dim_pub.passed, "total": dim_pub.total, "pct": dim_pub.pct},
    }
    return CompletenessReport(
        manifest_id=str(manifest["manifest_id"]),
        pack_version_code=pack.manifest.version_code,
        pack_is_demo=pack.manifest.is_demo,
        manifest_is_demo=bool(manifest.get("is_demo", False)),
        gate_passed=len(failures) == 0,
        expected_counts=exp_counts,
        found_counts=found_counts,
        dimensions=dimensions,
        failures=failures,
        traceability=rows,
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Validate curriculum pack completeness against an immutable expected manifest."
    )
    parser.add_argument("manifest_path", type=Path, help="Path to expected-manifest YAML/JSON file")
    parser.add_argument("pack_dir", type=Path, help="Path to declarative YAML curriculum pack dir")
    parser.add_argument(
        "--matrix-out",
        type=Path,
        default=None,
        help="Optional output path for the JSON traceability matrix",
    )
    args = parser.parse_args()

    raw = args.manifest_path.read_text(encoding="utf-8")
    manifest = (
        yaml.safe_load(raw) if args.manifest_path.suffix in {".yaml", ".yml"} else json.loads(raw)
    )
    pack = load_pack(args.pack_dir)
    report = evaluate_completeness(manifest, pack)

    if args.matrix_out is not None:
        args.matrix_out.write_text(
            json.dumps(asdict(report), indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    status = "PASS" if report.gate_passed else "FAIL"
    print(f"CURRICULUM COMPLETENESS GATE: {status} (manifest={report.manifest_id})")
    print(f"  expected={report.expected_counts}")
    print(f"  found   ={report.found_counts}")
    for name, d in report.dimensions.items():
        print(f"  [{name:11s}] {d['passed']}/{d['total']} ({d['pct']}%)")
    if report.failures:
        print(f"Failures ({len(report.failures)}):")
        for f in report.failures:
            print(f"  - [{f.dimension}] {f.location} ({f.source_id}): {f.reason}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
