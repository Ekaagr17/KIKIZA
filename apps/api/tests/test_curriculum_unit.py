"""Unit tests for curriculum schema contracts and router boundaries."""

import uuid

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from praxis_api.modules.curriculum.schemas import (
    SemesterSummary,
    SubjectListResponse,
)


def test_semester_number_enforces_one_through_eight() -> None:
    with pytest.raises(ValidationError):
        SemesterSummary(
            id=uuid.uuid4(),
            semester_number=0,
            title="Invalid",
            subject_count=0,
            is_demo=True,
        )
    with pytest.raises(ValidationError):
        SemesterSummary(
            id=uuid.uuid4(),
            semester_number=9,
            title="Invalid",
            subject_count=0,
            is_demo=True,
        )


def test_subject_list_limit_capped_at_100() -> None:
    with pytest.raises(ValidationError):
        SubjectListResponse(items=[], total=0, limit=101, offset=0)


async def test_openapi_exposes_curriculum_read_endpoints_only(client: AsyncClient) -> None:
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    paths = response.json()["paths"]

    expected = [
        "/api/v1/semesters",
        "/api/v1/semesters/{semester_id}/subjects",
        "/api/v1/subjects/{subject_slug}",
        "/api/v1/topics/{topic_slug}",
    ]
    for path in expected:
        assert path in paths
        assert list(paths[path].keys()) == ["get"]
