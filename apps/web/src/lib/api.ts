import type {
  HealthResponse,
  SemesterListResponse,
  SubjectDetailResponse,
  SubjectListResponse,
  TopicDetailResponse,
} from "@praxis/contracts";

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  return configured && configured.length > 0
    ? configured.replace(/\/$/, "")
    : DEFAULT_API_BASE_URL;
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`API returned HTTP ${response.status} for ${path}`);
  }

  return (await response.json()) as T;
}

export function fetchApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return fetchJson<HealthResponse>("/api/v1/health", signal);
}

export function fetchSemesters(
  signal?: AbortSignal,
): Promise<SemesterListResponse> {
  return fetchJson<SemesterListResponse>("/api/v1/semesters", signal);
}

export function fetchSemesterSubjects(
  semesterId: string,
  signal?: AbortSignal,
): Promise<SubjectListResponse> {
  return fetchJson<SubjectListResponse>(
    `/api/v1/semesters/${encodeURIComponent(semesterId)}/subjects?limit=50&offset=0`,
    signal,
  );
}

export function fetchSubjectDetail(
  subjectSlug: string,
  signal?: AbortSignal,
): Promise<SubjectDetailResponse> {
  return fetchJson<SubjectDetailResponse>(
    `/api/v1/subjects/${encodeURIComponent(subjectSlug)}`,
    signal,
  );
}

export function fetchTopicDetail(
  topicSlug: string,
  signal?: AbortSignal,
): Promise<TopicDetailResponse> {
  return fetchJson<TopicDetailResponse>(
    `/api/v1/topics/${encodeURIComponent(topicSlug)}`,
    signal,
  );
}
