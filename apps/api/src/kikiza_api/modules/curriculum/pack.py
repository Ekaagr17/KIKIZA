"""Declarative YAML curriculum pack models, archetype rules, and offline validator."""

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field

SubjectKind = Literal["core", "lab", "elective", "project", "seminar", "mandatory_non_credit"]
TopicArchetype = Literal[
    "concept_theory",
    "algorithm_code",
    "math_derivation",
    "systems_hardware",
    "lab_practical",
    "elective_survey",
]
CurriculumStatus = Literal["draft", "needs_review", "verified", "approved", "superseded"]
ContentPillar = Literal[
    "learn", "visualize", "experiment", "kikiza_live", "practice", "assess", "revise"
]
ContentOriginKind = Literal["authored", "demo", "ai_draft"]
BlockStatus = Literal["draft", "reviewed", "published"]
DifficultyLevel = Literal["introductory", "foundational", "intermediate", "advanced"]
PrerequisiteRelation = Literal["required", "recommended"]
SourceType = Literal[
    "official_handbook", "syllabus_pdf", "faculty_authored", "public_open", "demo_synthetic"
]
LicenseClassification = Literal[
    "restricted_internal", "institution_licensed", "public_open", "demo_synthetic"
]
VerificationStatus = Literal["unverified", "verified", "disputed"]

ARCHETYPE_REQUIRED_PILLARS: dict[TopicArchetype, frozenset[ContentPillar]] = {
    "algorithm_code": frozenset({"learn", "visualize", "kikiza_live", "practice", "revise"}),
    "concept_theory": frozenset({"learn", "practice", "revise"}),
    "math_derivation": frozenset({"learn", "practice", "revise"}),
    "systems_hardware": frozenset({"learn", "visualize", "practice", "revise"}),
    "lab_practical": frozenset({"learn", "assess"}),
    "elective_survey": frozenset({"learn", "revise"}),
}


class PackSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: SourceType
    title: str = Field(min_length=1)
    document_code: str = Field(min_length=1)
    edition_label: str | None = None
    license_classification: LicenseClassification
    notes: str | None = None


class PackManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    programme_key: str = Field(min_length=1)
    version_code: str = Field(min_length=1)
    title: str = Field(min_length=1)
    status: CurriculumStatus = "draft"
    is_demo: bool = False
    reviewed_by: str | None = None
    review_note: str | None = None
    source: PackSource
    semester_files: list[str] = Field(min_length=1)


class PackProvenance(BaseModel):
    model_config = ConfigDict(extra="forbid")

    section_ref: str = Field(min_length=1)
    page_range: str | None = None
    import_method: Literal["manual_entry", "pdf_assisted", "seed_demo", "migrated"] = "manual_entry"
    verification_status: VerificationStatus = "unverified"
    reviewed_by: str | None = None
    notes: str | None = None


class PackContentBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pillar: ContentPillar
    content_kind: str = Field(min_length=1)
    title: str = Field(min_length=1)
    body_markdown: str | None = None
    payload_json: dict[str, object] = Field(default_factory=dict)
    sequence_order: int = Field(ge=0)
    origin_kind: ContentOriginKind = "authored"
    status: BlockStatus = "draft"


class PackQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1)
    question_type: Literal["mcq", "predict_output", "debug_python", "coding_python"] = "mcq"
    prompt: str = Field(min_length=1)
    options: list[str] = Field(min_length=2)
    correct_option_index: int = Field(ge=0)
    explanation: str = Field(min_length=1)
    difficulty: DifficultyLevel = "foundational"
    sequence_order: int = Field(ge=0)
    origin_kind: ContentOriginKind = "authored"
    status: BlockStatus = "draft"


class PackTopicPrerequisite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str = Field(min_length=1)
    relation_type: PrerequisiteRelation = "required"


class PackSubtopic(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str = Field(min_length=1)
    title: str = Field(min_length=1)
    summary: str | None = None
    sequence_order: int = Field(ge=0)
    estimated_minutes: int | None = Field(default=None, ge=0)
    difficulty: DifficultyLevel = "foundational"
    topic_archetype: TopicArchetype = "concept_theory"
    canonical_key: str | None = None
    status: CurriculumStatus = "draft"
    provenance: PackProvenance
    content_blocks: list[PackContentBlock] = Field(default_factory=list)
    questions: list[PackQuestion] = Field(default_factory=list)


class PackTopic(PackSubtopic):
    prerequisites: list[PackTopicPrerequisite] = Field(default_factory=list)
    subtopics: list[PackSubtopic] = Field(default_factory=list)


class PackUnit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    unit_number: int = Field(ge=1)
    title: str = Field(min_length=1)
    summary: str | None = None
    sequence_order: int = Field(ge=0)
    estimated_hours: float | None = Field(default=None, ge=0)
    status: CurriculumStatus = "draft"
    provenance: PackProvenance
    topics: list[PackTopic] = Field(default_factory=list)


class PackSubjectPrerequisite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1)
    relation_type: PrerequisiteRelation = "required"


class PackSubject(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1)
    slug: str = Field(min_length=1)
    title: str = Field(min_length=1)
    summary: str | None = None
    credits: float | None = Field(default=None, ge=0)
    category: str | None = None
    subject_kind: SubjectKind = "core"
    sequence_order: int = Field(ge=0)
    status: CurriculumStatus = "draft"
    provenance: PackProvenance
    prerequisites: list[PackSubjectPrerequisite] = Field(default_factory=list)
    units: list[PackUnit] = Field(default_factory=list)


class PackSemester(BaseModel):
    model_config = ConfigDict(extra="forbid")

    semester_number: int = Field(ge=1, le=8)
    title: str = Field(min_length=1)
    summary: str | None = None
    sequence_order: int = Field(ge=0)
    subjects: list[PackSubject] = Field(default_factory=list)


class LoadedPack(BaseModel):
    manifest: PackManifest
    semesters: list[PackSemester]


_RESTRICTED_MARKERS = ("energy acres", "knowledge acres", "bidholi", "kandoli", "iqac", "socs")


def load_pack(pack_dir: Path) -> LoadedPack:
    """Read manifest.yaml and referenced semester YAML files safely."""
    manifest_path = pack_dir / "manifest.yaml"
    if not manifest_path.is_file():
        raise ValueError(f"Missing manifest.yaml in {pack_dir}")
    manifest_raw = yaml.safe_load(manifest_path.read_text(encoding="utf-8"))
    manifest = PackManifest.model_validate(manifest_raw)

    semesters: list[PackSemester] = []
    for rel in manifest.semester_files:
        sem_path = (pack_dir / rel).resolve()
        if not sem_path.is_relative_to(pack_dir.resolve()):
            raise ValueError(f"Semester file escapes pack directory: {rel}")
        if not sem_path.is_file():
            raise ValueError(f"Missing semester file: {rel}")
        sem_raw = yaml.safe_load(sem_path.read_text(encoding="utf-8"))
        semesters.append(PackSemester.model_validate(sem_raw))
    return LoadedPack(manifest=manifest, semesters=semesters)


def _has_cycle(nodes: set[str], edges: list[tuple[str, str]]) -> bool:
    """Return True if directed graph (node -> prereq) contains a cycle."""
    adj: dict[str, list[str]] = {n: [] for n in nodes}
    for src, dst in edges:
        if src in adj and dst in adj:
            adj[src].append(dst)
    # 0=unvisited, 1=visiting, 2=done
    state: dict[str, int] = dict.fromkeys(nodes, 0)

    def dfs(node: str) -> bool:
        state[node] = 1
        for nxt in adj[node]:
            if state[nxt] == 1:
                return True
            if state[nxt] == 0 and dfs(nxt):
                return True
        state[node] = 2
        return False

    return any(state[n] == 0 and dfs(n) for n in nodes)


def validate_pack(pack: LoadedPack) -> list[str]:
    """Validate structural integrity, ordering, DAG acyclicity, provenance, and MCQs."""
    errors: list[str] = []
    manifest = pack.manifest

    if manifest.is_demo and manifest.source.license_classification != "demo_synthetic":
        errors.append("Demo pack must use license_classification='demo_synthetic'.")

    # Guard against accidental paste of restricted handbook identifiers into committed packs.
    raw_dump = pack.model_dump_json().lower()
    for marker in _RESTRICTED_MARKERS:
        if marker in raw_dump and manifest.is_demo:
            errors.append(f"Demo pack contains restricted source marker: '{marker}'.")

    # Semester checks
    sem_nums = [s.semester_number for s in pack.semesters]
    if len(sem_nums) != len(set(sem_nums)):
        errors.append("Duplicate semester_number entries found.")
    sem_orders = sorted(s.sequence_order for s in pack.semesters)
    if sem_orders != list(range(len(pack.semesters))):
        errors.append("Semester sequence_order values must be contiguous starting at 0.")

    all_subject_codes: set[str] = set()
    all_subject_slugs: set[str] = set()
    subject_edges: list[tuple[str, str]] = []
    all_topic_slugs: set[str] = set()
    topic_edges: list[tuple[str, str]] = []

    for sem in pack.semesters:
        subj_orders = sorted(subj.sequence_order for subj in sem.subjects)
        if subj_orders != list(range(len(sem.subjects))):
            errors.append(
                f"Semester {sem.semester_number}: subject sequence_order must be contiguous 0..n-1."
            )

        for subj in sem.subjects:
            if subj.code in all_subject_codes:
                errors.append(f"Duplicate subject code: {subj.code}")
            if subj.slug in all_subject_slugs:
                errors.append(f"Duplicate subject slug: {subj.slug}")
            all_subject_codes.add(subj.code)
            all_subject_slugs.add(subj.slug)

            if subj.status == "approved" and subj.provenance.verification_status != "verified":
                errors.append(
                    f"Subject {subj.code} is 'approved' but provenance is not 'verified'."
                )
            for sp in subj.prerequisites:
                if sp.code == subj.code:
                    errors.append(f"Subject {subj.code} cannot be a prerequisite of itself.")
                subject_edges.append((subj.code, sp.code))

            unit_orders = sorted(u.sequence_order for u in subj.units)
            if unit_orders != list(range(len(subj.units))):
                errors.append(
                    f"Subject {subj.code}: unit sequence_order must be contiguous 0..n-1."
                )
            unit_nums = [u.unit_number for u in subj.units]
            if len(unit_nums) != len(set(unit_nums)):
                errors.append(f"Subject {subj.code}: duplicate unit_number values.")

            for unit in subj.units:
                if unit.status == "approved" and unit.provenance.verification_status != "verified":
                    errors.append(
                        f"Subject {subj.code} Unit {unit.unit_number} is 'approved' "
                        "but provenance is not 'verified'."
                    )
                root_orders = sorted(t.sequence_order for t in unit.topics)
                if root_orders != list(range(len(unit.topics))):
                    errors.append(
                        f"{subj.code} Unit {unit.unit_number}: topic sequence_order "
                        "must be contiguous 0..n-1."
                    )

                for topic in unit.topics:
                    _validate_topic_entry(
                        topic,
                        label=f"{subj.code}/U{unit.unit_number}/{topic.slug}",
                        all_topic_slugs=all_topic_slugs,
                        errors=errors,
                    )
                    for tp in topic.prerequisites:
                        if tp.slug == topic.slug:
                            errors.append(f"Topic {topic.slug} cannot depend on itself.")
                        topic_edges.append((topic.slug, tp.slug))

                    sub_orders = sorted(st.sequence_order for st in topic.subtopics)
                    if sub_orders != list(range(len(topic.subtopics))):
                        errors.append(
                            f"Topic {topic.slug}: subtopic sequence_order "
                            "must be contiguous 0..n-1."
                        )
                    for sub in topic.subtopics:
                        _validate_topic_entry(
                            sub,
                            label=f"{subj.code}/U{unit.unit_number}/{topic.slug}/{sub.slug}",
                            all_topic_slugs=all_topic_slugs,
                            errors=errors,
                        )

    # Referential & cycle checks
    for src, dst in subject_edges:
        if dst not in all_subject_codes:
            errors.append(f"Subject {src} references unknown prerequisite code: {dst}")
    if _has_cycle(all_subject_codes, subject_edges):
        errors.append("Subject prerequisite graph contains a cycle.")

    for src, dst in topic_edges:
        if dst not in all_topic_slugs:
            errors.append(f"Topic {src} references unknown prerequisite slug: {dst}")
    if _has_cycle(all_topic_slugs, topic_edges):
        errors.append("Topic prerequisite graph contains a cycle.")

    return errors


def _validate_topic_entry(
    topic: PackSubtopic,
    *,
    label: str,
    all_topic_slugs: set[str],
    errors: list[str],
) -> None:
    if topic.slug in all_topic_slugs:
        errors.append(f"Duplicate topic/subtopic slug: {topic.slug} ({label})")
    all_topic_slugs.add(topic.slug)

    if topic.status == "approved" and topic.provenance.verification_status != "verified":
        errors.append(f"{label} is 'approved' but provenance is not 'verified'.")

    # Content block ordering & AI draft safety
    by_pillar: dict[str, list[int]] = {}
    for blk in topic.content_blocks:
        if blk.status == "published" and blk.origin_kind == "ai_draft":
            errors.append(f"{label}: ai_draft block '{blk.title}' cannot be 'published'.")
        by_pillar.setdefault(blk.pillar, []).append(blk.sequence_order)
    for pillar, orders in by_pillar.items():
        if sorted(orders) != list(range(len(orders))):
            errors.append(f"{label}: pillar '{pillar}' block orders must be contiguous 0..n-1.")

    # Question ordering & option validation
    q_codes: set[str] = set()
    q_orders: list[int] = []
    for q in topic.questions:
        if q.code in q_codes:
            errors.append(f"{label}: duplicate question code '{q.code}'.")
        q_codes.add(q.code)
        q_orders.append(q.sequence_order)
        if q.status == "published" and q.origin_kind == "ai_draft":
            errors.append(f"{label}: ai_draft question '{q.code}' cannot be 'published'.")
        if any(not isinstance(opt, str) or not opt.strip() for opt in q.options):
            errors.append(f"{label}: question '{q.code}' contains blank option text.")
        if q.correct_option_index >= len(q.options):
            errors.append(
                f"{label}: question '{q.code}' correct_option_index "
                f"{q.correct_option_index} out of bounds for {len(q.options)} options."
            )
    if q_orders and sorted(q_orders) != list(range(len(q_orders))):
        errors.append(f"{label}: question sequence_order must be contiguous 0..n-1.")
