"""Unit tests for declarative YAML curriculum pack validation & security guards."""

from pathlib import Path

import pytest

from kikiza_api.modules.curriculum.pack import (
    LoadedPack,
    PackContentBlock,
    PackManifest,
    PackProvenance,
    PackQuestion,
    PackSemester,
    PackSource,
    PackSubject,
    PackSubjectPrerequisite,
    PackTopic,
    PackTopicPrerequisite,
    PackUnit,
    load_pack,
    validate_pack,
)

DEMO_PACK_DIR = Path(__file__).resolve().parents[3] / "curriculum" / "packs" / "demo-v1"


def _prov() -> PackProvenance:
    return PackProvenance(section_ref="s1", verification_status="verified", reviewed_by="tester")


def _minimal_pack() -> LoadedPack:
    return LoadedPack(
        manifest=PackManifest(
            programme_key="btech-cse",
            version_code="test-v1",
            title="Test Pack",
            status="draft",
            is_demo=True,
            source=PackSource(
                source_type="demo_synthetic",
                title="Synthetic",
                document_code="SYN-1",
                license_classification="demo_synthetic",
            ),
            semester_files=["sem-01.yaml"],
        ),
        semesters=[
            PackSemester(
                semester_number=1,
                title="Semester 1",
                sequence_order=0,
                subjects=[
                    PackSubject(
                        code="S1",
                        slug="s1",
                        title="Subject 1",
                        sequence_order=0,
                        provenance=_prov(),
                        units=[
                            PackUnit(
                                unit_number=1,
                                title="Unit 1",
                                sequence_order=0,
                                provenance=_prov(),
                                topics=[
                                    PackTopic(
                                        slug="t1",
                                        title="Topic 1",
                                        sequence_order=0,
                                        provenance=_prov(),
                                    )
                                ],
                            )
                        ],
                    )
                ],
            )
        ],
    )


def test_real_demo_pack_is_valid_and_covers_all_eight_semesters() -> None:
    pack = load_pack(DEMO_PACK_DIR)
    assert validate_pack(pack) == []
    assert [s.semester_number for s in pack.semesters] == [1, 2, 3, 4, 5, 6, 7, 8]


def test_rejects_sequence_gaps_and_duplicate_slugs() -> None:
    pack = _minimal_pack()
    pack.semesters[0].subjects[0].units[0].topics.append(
        PackTopic(slug="t1", title="Dup", sequence_order=2, provenance=_prov())
    )
    errors = validate_pack(pack)
    assert any("Duplicate topic/subtopic slug" in e for e in errors)
    assert any("contiguous 0..n-1" in e for e in errors)


def test_rejects_subject_and_topic_cycles() -> None:
    pack = _minimal_pack()
    s1 = pack.semesters[0].subjects[0]
    s2 = PackSubject(
        code="S2",
        slug="s2",
        title="Subject 2",
        sequence_order=1,
        provenance=_prov(),
        prerequisites=[PackSubjectPrerequisite(code="S1")],
        units=[
            PackUnit(
                unit_number=1,
                title="Unit 1",
                sequence_order=0,
                provenance=_prov(),
                topics=[
                    PackTopic(
                        slug="t2",
                        title="Topic 2",
                        sequence_order=0,
                        provenance=_prov(),
                        prerequisites=[PackTopicPrerequisite(slug="t1")],
                    )
                ],
            )
        ],
    )
    s1.prerequisites.append(PackSubjectPrerequisite(code="S2"))
    s1.units[0].topics[0].prerequisites.append(PackTopicPrerequisite(slug="t2"))
    pack.semesters[0].subjects.append(s2)

    errors = validate_pack(pack)
    assert any("Subject prerequisite graph contains a cycle" in e for e in errors)
    assert any("Topic prerequisite graph contains a cycle" in e for e in errors)


def test_rejects_unverified_approved_ai_draft_and_bad_mcq_and_restricted_markers() -> None:
    pack = _minimal_pack()
    topic = pack.semesters[0].subjects[0].units[0].topics[0]
    topic.status = "approved"
    topic.provenance.verification_status = "unverified"
    topic.summary = "Mentions Bidholi campus"
    topic.content_blocks.append(
        PackContentBlock(
            pillar="learn",
            content_kind="explanation",
            title="Unreviewed AI",
            sequence_order=0,
            origin_kind="ai_draft",
            status="published",
        )
    )
    topic.questions.append(
        PackQuestion(
            code="q1",
            prompt="Bad?",
            options=["A", " "],
            correct_option_index=2,
            explanation="exp",
            sequence_order=0,
            origin_kind="ai_draft",
            status="published",
        )
    )
    errors = validate_pack(pack)
    assert any("not 'verified'" in e for e in errors)
    assert any("restricted source marker" in e for e in errors)
    assert any("ai_draft block" in e for e in errors)
    assert any("ai_draft question" in e for e in errors)
    assert any("blank option text" in e for e in errors)
    assert any("out of bounds" in e for e in errors)


def test_load_pack_blocks_path_traversal(tmp_path: Path) -> None:
    (tmp_path / "manifest.yaml").write_text(
        """
schema_version: 1
programme_key: btech-cse
version_code: trav-v1
title: Traversal Test
is_demo: true
source:
  source_type: demo_synthetic
  title: Synthetic
  document_code: SYN-T
  license_classification: demo_synthetic
semester_files:
  - ../outside.yaml
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="escapes pack directory"):
        load_pack(tmp_path)
