"""API health, OpenAPI contract, headers, and error-envelope tests."""

import uuid

import pytest
from httpx import AsyncClient

from praxis_api.main import resolve_request_id


async def test_health_without_database_reports_degraded_not_configured(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "degraded"
    assert body["service"] == "praxis-api"
    assert body["version"] == "0.1.0"
    assert body["database"] == {"status": "not_configured"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert response.headers["x-request-id"]


async def test_readiness_without_database_returns_503(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health/ready")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["database"]["status"] == "not_configured"


async def test_request_id_echoed_when_valid(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health", headers={"X-Request-ID": "req-abc_1.23"})
    assert response.status_code == 200
    assert response.headers["x-request-id"] == "req-abc_1.23"


@pytest.mark.parametrize(
    "bad_id",
    [
        "bad id with spaces",
        "bad/id;drop=1",
        "a" * 129,
        "req\t123",
        "req\r\nInjected: 1",
        "req\x00null",
        "req-ünicode",
        "",
    ],
)
def test_resolve_request_id_replaces_invalid_values(bad_id: str) -> None:
    resolved = resolve_request_id(bad_id)
    assert resolved != bad_id
    assert uuid.UUID(resolved).version == 4


async def test_invalid_http_request_id_is_replaced_with_uuid(client: AsyncClient) -> None:
    bad_value = "invalid request id!"
    response = await client.get("/api/v1/health", headers={"X-Request-ID": bad_value})
    assert response.status_code == 200
    returned_id = response.headers["x-request-id"]
    assert returned_id != bad_value
    assert uuid.UUID(returned_id).version == 4


async def test_oversized_http_request_id_is_replaced_with_uuid(client: AsyncClient) -> None:
    oversized = "x" * 129
    response = await client.get("/api/v1/health", headers={"X-Request-ID": oversized})
    assert response.status_code == 200
    returned_id = response.headers["x-request-id"]
    assert returned_id != oversized
    assert uuid.UUID(returned_id).version == 4


async def test_not_found_returns_consistent_error_envelope(client: AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "http_404"
    assert body["error"]["request_id"] == response.headers["x-request-id"]


async def test_openapi_schema_exposes_health_endpoints(client: AsyncClient) -> None:
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert schema["openapi"].startswith("3.1")
    assert "/api/v1/health" in schema["paths"]
    assert "/api/v1/health/ready" in schema["paths"]


async def test_cors_allows_configured_origin_and_omits_others(client: AsyncClient) -> None:
    allowed = await client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"

    disallowed = await client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in disallowed.headers
