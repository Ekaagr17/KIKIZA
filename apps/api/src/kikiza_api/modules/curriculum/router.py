"""Read-only versioned curriculum & local demo API routes.

No unauthenticated write endpoints are exposed. Management write flows and
authenticated student-owned progress arrive in Milestone 2B.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.curriculum import service
from kikiza_api.modules.curriculum.schemas import (
    SemesterListResponse,
    SpecializationListResponse,
    SubjectDetailResponse,
    SubjectListResponse,
    TopicDetailResponse,
)

router = APIRouter(tags=["curriculum"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get("/semesters", response_model=SemesterListResponse, summary="List B.Tech CSE semesters")
async def list_semesters(session: DbSession) -> SemesterListResponse:
    return await service.get_semesters(session)


@router.get(
    "/curriculum/specializations",
    response_model=SpecializationListResponse,
    summary="List active B.Tech CSE specialization tracks",
)
async def list_specializations(session: DbSession) -> SpecializationListResponse:
    return await service.get_specializations(session)


@router.get(
    "/semesters/{semester_id}/subjects",
    response_model=SubjectListResponse,
    responses={404: {"model": ErrorResponse, "description": "Semester not found"}},
    summary="List approved subjects in a semester",
)
async def list_semester_subjects(
    semester_id: uuid.UUID,
    session: DbSession,
    specialization: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> SubjectListResponse:
    try:
        return await service.get_subjects_in_semester(
            session,
            semester_id,
            specialization_slug=specialization,
            limit=limit,
            offset=offset,
        )
    except service.CurriculumNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/subjects/{subject_slug}",
    response_model=SubjectDetailResponse,
    responses={404: {"model": ErrorResponse, "description": "Subject not found"}},
    summary="Get an approved subject with ordered units and topics",
)
async def get_subject(subject_slug: str, session: DbSession) -> SubjectDetailResponse:
    try:
        return await service.get_subject_detail(session, subject_slug)
    except service.CurriculumNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/topics/{topic_slug}",
    response_model=TopicDetailResponse,
    responses={404: {"model": ErrorResponse, "description": "Topic not found"}},
    summary="Get an approved topic with published learning blocks and provenance",
)
async def get_topic(topic_slug: str, session: DbSession) -> TopicDetailResponse:
    try:
        return await service.get_topic_detail(session, topic_slug)
    except service.CurriculumNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
