"""F-06-compliant coding exercise listing, submission, and server-side grading.

Hidden test inputs and expected outputs NEVER enter student responses or worker payloads.
Grading inspects strictly raw ``stdout`` via ``assessments.grader.compare_raw_output`` —
visualization trace steps are never consulted.
"""

import uuid
from typing import Literal, cast

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings
from praxis_api.modules.assessments.grader import (
    ComparisonMode,
    build_public_test_feedback,
    compare_raw_output,
)
from praxis_api.modules.curriculum.models import Topic
from praxis_api.modules.execution import repository
from praxis_api.modules.execution.models import (
    TERMINAL_JOB_STATUSES,
    CodeSubmission,
    CodingExercise,
    CodingTestCase,
    ExecutionJob,
)
from praxis_api.modules.execution.schemas import (
    CodingExerciseDetail,
    CodingExerciseListResponse,
    CodingExerciseSubmitAccepted,
    CodingExerciseSummary,
    CodingSampleTestPublic,
    CodingSubmissionListResponse,
    CodingSubmissionResponse,
    CodingTestResultPublic,
    ExecutionLanguage,
)
from praxis_api.modules.execution.service import (
    ExecutionConcurrencyLimitError,
    ExecutionDisabledError,
    ExecutionNotFoundError,
)
from praxis_api.modules.gamification import service as gamification_service


class CodingGradingPendingError(RuntimeError):
    """Raised when one or more submission test jobs have not yet reached a terminal state."""


class CodingGradingValidationError(ValueError):
    """Raised when submitted job IDs do not match the exercise's test suite."""


def _map_submission(sub: CodeSubmission) -> CodingSubmissionResponse:
    results = [
        CodingTestResultPublic(
            label=str(r.get("label", "Test")),
            is_hidden=bool(r.get("is_hidden", True)),
            passed=bool(r.get("passed", False)),
            actual_stdout=(
                None if bool(r.get("is_hidden", True)) else cast(str | None, r.get("actual_stdout"))
            ),
            expected_output=(
                None
                if bool(r.get("is_hidden", True))
                else cast(str | None, r.get("expected_output"))
            ),
            hint_on_fail=cast(str | None, r.get("hint_on_fail")),
        )
        for r in sub.test_results_json
    ]
    return CodingSubmissionResponse(
        submission_id=sub.id,
        exercise_id=sub.exercise_id,
        execution_job_id=sub.execution_job_id,
        passed_count=sub.passed_count,
        total_count=sub.total_count,
        all_passed=sub.all_passed,
        test_results=results,
        submitted_at=sub.submitted_at,
    )


async def list_published_exercises(
    session: AsyncSession, *, settings: Settings, topic_slug: str | None = None
) -> CodingExerciseListResponse:
    stmt = (
        select(CodingExercise, Topic)
        .join(Topic, Topic.id == CodingExercise.topic_id)
        .where(CodingExercise.status == "published", Topic.status == "approved")
        .order_by(CodingExercise.created_at.asc())
    )
    if topic_slug is not None:
        stmt = stmt.where(Topic.slug == topic_slug)
    rows = (await session.execute(stmt)).all()

    items: list[CodingExerciseSummary] = []
    for ex, topic in rows:
        tests = (
            (
                await session.execute(
                    select(CodingTestCase).where(CodingTestCase.exercise_id == ex.id)
                )
            )
            .scalars()
            .all()
        )
        sample_count = sum(1 for tc in tests if not tc.is_hidden)
        hidden_count = sum(1 for tc in tests if tc.is_hidden)
        items.append(
            CodingExerciseSummary(
                id=ex.id,
                topic_id=ex.topic_id,
                topic_slug=topic.slug,
                topic_title=topic.title,
                language=cast(ExecutionLanguage, ex.language),
                title=ex.title,
                comparison_mode=cast(Literal["exact", "trimmed_lines"], ex.comparison_mode),
                time_limit_ms=ex.time_limit_ms,
                memory_limit_mib=ex.memory_limit_mib,
                sample_test_count=sample_count,
                hidden_test_count=hidden_count,
                is_demo=ex.is_demo,
            )
        )
    return CodingExerciseListResponse(
        items=items,
        total=len(items),
        execution_enabled=settings.praxis_execution_enabled,
    )


async def get_published_exercise_detail(
    session: AsyncSession, *, exercise_id: uuid.UUID, settings: Settings
) -> CodingExerciseDetail:
    stmt = (
        select(CodingExercise, Topic)
        .join(Topic, Topic.id == CodingExercise.topic_id)
        .where(
            CodingExercise.id == exercise_id,
            CodingExercise.status == "published",
            Topic.status == "approved",
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    if row is None:
        raise ExecutionNotFoundError("Coding exercise not found")
    ex, topic = row

    tests = (
        (
            await session.execute(
                select(CodingTestCase)
                .where(CodingTestCase.exercise_id == ex.id)
                .order_by(CodingTestCase.sequence_order.asc())
            )
        )
        .scalars()
        .all()
    )
    samples = [
        CodingSampleTestPublic(
            label=tc.label,
            stdin_text=tc.stdin_text,
            expected_output=tc.expected_output,
            sequence_order=tc.sequence_order,
        )
        for tc in tests
        if not tc.is_hidden
    ]
    hidden_count = sum(1 for tc in tests if tc.is_hidden)
    return CodingExerciseDetail(
        id=ex.id,
        topic_id=ex.topic_id,
        topic_slug=topic.slug,
        topic_title=topic.title,
        language=cast(ExecutionLanguage, ex.language),
        title=ex.title,
        prompt=ex.prompt,
        starter_code=ex.starter_code,
        comparison_mode=cast(Literal["exact", "trimmed_lines"], ex.comparison_mode),
        time_limit_ms=ex.time_limit_ms,
        memory_limit_mib=ex.memory_limit_mib,
        trace_step_limit=ex.trace_step_limit,
        sample_tests=samples,
        hidden_test_count=hidden_count,
        execution_enabled=settings.praxis_execution_enabled,
        is_demo=ex.is_demo,
    )


async def submit_exercise_tests(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    exercise_id: uuid.UUID,
    source_code: str,
    settings: Settings,
) -> CodingExerciseSubmitAccepted:
    """Enqueue one isolated job per test case (expected outputs stay strictly in FastAPI)."""
    if not settings.praxis_execution_enabled:
        raise ExecutionDisabledError(
            "Code execution is currently disabled pending hardened production runtime."
        )

    ex = (
        await session.execute(
            select(CodingExercise)
            .where(CodingExercise.id == exercise_id, CodingExercise.status == "published")
            .limit(1)
        )
    ).scalar_one_or_none()
    if ex is None:
        raise ExecutionNotFoundError("Coding exercise not found")

    tests = (
        (
            await session.execute(
                select(CodingTestCase)
                .where(CodingTestCase.exercise_id == ex.id)
                .order_by(CodingTestCase.sequence_order.asc())
            )
        )
        .scalars()
        .all()
    )
    if not tests:
        raise CodingGradingValidationError("Coding exercise has no configured test cases")
    if len(tests) > 10:
        raise CodingGradingValidationError("Coding exercise exceeds maximum test case limit")

    await repository.lock_user_enqueue_slot(session, user_id)
    active = await repository.count_active_jobs_for_user(session, user_id)
    if active > 0 or active >= settings.praxis_exec_max_active_per_user:
        raise ExecutionConcurrencyLimitError("Wait for active execution jobs to finish first")

    has_worker = await repository.has_fresh_worker(
        session, ttl_seconds=settings.praxis_exec_worker_heartbeat_ttl_seconds
    )
    initial_status = "queued" if has_worker else "worker_unavailable"

    job_ids: list[uuid.UUID] = []
    for tc in tests:
        job = ExecutionJob(
            user_id=user_id,
            topic_id=ex.topic_id,
            exercise_id=ex.id,
            language=ex.language,
            mode="submit_tests",
            source_code=source_code,
            stdin_text=tc.stdin_text,
            status=initial_status,
        )
        session.add(job)
        await session.flush()
        ev_type = "terminal" if initial_status == "worker_unavailable" else "status"
        await repository.append_job_event(
            session,
            job_id=job.id,
            event_type=ev_type,
            payload={"status": initial_status, "has_trace": False},
        )
        job_ids.append(job.id)

    await session.commit()
    return CodingExerciseSubmitAccepted(
        exercise_id=ex.id,
        job_ids=job_ids,
        total_tests=len(tests),
        visible_tests=sum(1 for tc in tests if not tc.is_hidden),
        hidden_tests=sum(1 for tc in tests if tc.is_hidden),
    )


async def grade_exercise_submission(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    exercise_id: uuid.UUID,
    job_ids: list[uuid.UUID],
) -> CodingSubmissionResponse:
    """Grade completed student-owned submit_tests jobs strictly against raw stdout (F-06)."""
    if len(set(job_ids)) != len(job_ids):
        raise CodingGradingValidationError("Duplicate job IDs are not permitted")

    ex = (
        await session.execute(
            select(CodingExercise)
            .where(CodingExercise.id == exercise_id, CodingExercise.status == "published")
            .limit(1)
        )
    ).scalar_one_or_none()
    if ex is None:
        raise ExecutionNotFoundError("Coding exercise not found")

    tests = (
        (
            await session.execute(
                select(CodingTestCase)
                .where(CodingTestCase.exercise_id == ex.id)
                .order_by(CodingTestCase.sequence_order.asc())
            )
        )
        .scalars()
        .all()
    )
    if len(job_ids) != len(tests):
        raise CodingGradingValidationError("Job count does not match exercise test cases")

    jobs_by_id: dict[uuid.UUID, ExecutionJob] = {}
    for jid in job_ids:
        job = (
            await session.execute(
                select(ExecutionJob)
                .where(
                    ExecutionJob.id == jid,
                    ExecutionJob.user_id == user_id,
                    ExecutionJob.exercise_id == ex.id,
                    ExecutionJob.mode == "submit_tests",
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        if job is None:
            raise ExecutionNotFoundError("Submission job not found")
        if job.status not in TERMINAL_JOB_STATUSES:
            raise CodingGradingPendingError("One or more test jobs are still executing")
        jobs_by_id[jid] = job

    passed_count = 0
    results_json: list[dict[str, object]] = []
    cmp_mode = cast(ComparisonMode, ex.comparison_mode)

    for jid, tc in zip(job_ids, tests, strict=True):
        job = jobs_by_id[jid]
        if job.stdin_text != tc.stdin_text:
            raise CodingGradingValidationError("Job stdin does not match expected test case")
        passed = job.status == "succeeded" and compare_raw_output(
            job.stdout, tc.expected_output, mode=cmp_mode
        )
        if passed:
            passed_count += 1
        feedback = build_public_test_feedback(
            test_label=tc.label,
            is_hidden=tc.is_hidden,
            passed=passed,
            actual_stdout=job.stdout,
            expected_output=tc.expected_output,
            hint_on_fail=tc.hint_on_fail,
        )
        results_json.append(feedback.model_dump())

    all_passed = passed_count == len(tests) and len(tests) > 0
    sub = CodeSubmission(
        user_id=user_id,
        exercise_id=ex.id,
        execution_job_id=job_ids[0],
        passed_count=passed_count,
        total_count=len(tests),
        all_passed=all_passed,
        test_results_json=results_json,
    )
    session.add(sub)
    await session.flush()

    if all_passed:
        await gamification_service.award_xp_event(
            session,
            user_id=user_id,
            source_type="coding_pass",
            source_ref_id=str(ex.id),
            idempotency_key=f"coding_pass:{user_id}:{ex.id}",
            base_xp=40,
        )

    await session.commit()
    return _map_submission(sub)


async def list_my_exercise_submissions(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    exercise_id: uuid.UUID,
    limit: int = 20,
) -> CodingSubmissionListResponse:
    stmt = (
        select(CodeSubmission)
        .where(
            CodeSubmission.user_id == user_id,
            CodeSubmission.exercise_id == exercise_id,
        )
        .order_by(CodeSubmission.submitted_at.desc(), CodeSubmission.id.desc())
        .limit(max(1, min(limit, 50)))
    )
    rows = (await session.execute(stmt)).scalars().all()
    items = [_map_submission(sub) for sub in rows]
    return CodingSubmissionListResponse(items=items, total=len(items))
