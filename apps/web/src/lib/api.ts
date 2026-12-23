import type {
  AuthSessionResponse,
  HealthResponse,
  SemesterListResponse,
  SubjectDetailResponse,
  SubjectListResponse,
  TopicDetailResponse,
  PracticeQuestionListResponse,
  DemoCheckResponse,
  AttemptSubmitResponse,
  AttemptHistoryResponse,
  StudentProgressSummaryResponse,
  SingleTopicProgressResponse,
  ProgressStatus,
} from "@praxis/contracts";

const DEFAULT_INTERNAL_API_BASE = "http://127.0.0.1:8000";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = `http_${status}`) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getApiBaseUrl(): string {
  // Browser requests use same-origin relative paths proxied by next.config.ts rewrites
  // so HttpOnly session cookies stay strictly first-party.
  if (typeof window !== "undefined") {
    return "";
  }
  const internal = process.env.PRAXIS_API_INTERNAL_URL?.trim();
  const configured = internal || process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  return configured && configured.length > 0
    ? configured.replace(/\/$/, "")
    : DEFAULT_INTERNAL_API_BASE;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  csrfToken?: string | null;
  cookieHeader?: string;
  signal?: AbortSignal;
}

async function requestJson<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (opts.csrfToken) {
    headers["X-CSRF-Token"] = opts.csrfToken;
  }
  if (opts.cookieHeader) {
    headers.Cookie = opts.cookieHeader;
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
    signal: opts.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  if (!response.ok) {
    let message = `API returned HTTP ${response.status} for ${path}`;
    let code = `http_${response.status}`;
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (payload.error?.message) message = payload.error.message;
      if (payload.error?.code) code = payload.error.code;
    } catch {
      // Keep fallback message when body is non-JSON.
    }
    throw new ApiError(response.status, message, code);
  }

  return (await response.json()) as T;
}

export function fetchApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/v1/health", { signal });
}

export function fetchSemesters(
  signal?: AbortSignal,
): Promise<SemesterListResponse> {
  return requestJson<SemesterListResponse>("/api/v1/semesters", { signal });
}

export function fetchSemesterSubjects(
  semesterId: string,
  signal?: AbortSignal,
): Promise<SubjectListResponse> {
  return requestJson<SubjectListResponse>(
    `/api/v1/semesters/${encodeURIComponent(semesterId)}/subjects?limit=50&offset=0`,
    { signal },
  );
}

export function fetchSubjectDetail(
  subjectSlug: string,
  signal?: AbortSignal,
): Promise<SubjectDetailResponse> {
  return requestJson<SubjectDetailResponse>(
    `/api/v1/subjects/${encodeURIComponent(subjectSlug)}`,
    { signal },
  );
}

export function fetchTopicDetail(
  topicSlug: string,
  signal?: AbortSignal,
): Promise<TopicDetailResponse> {
  return requestJson<TopicDetailResponse>(
    `/api/v1/topics/${encodeURIComponent(topicSlug)}`,
    { signal },
  );
}

export function fetchTopicQuestions(
  topicSlug: string,
  signal?: AbortSignal,
): Promise<PracticeQuestionListResponse> {
  return requestJson<PracticeQuestionListResponse>(
    `/api/v1/topics/${encodeURIComponent(topicSlug)}/questions`,
    { signal },
  );
}

export function checkDemoPracticeAnswer(
  questionId: string,
  selectedOptionIndex: number,
): Promise<DemoCheckResponse> {
  return requestJson<DemoCheckResponse>("/api/v1/practice/check", {
    method: "POST",
    body: {
      question_id: questionId,
      selected_option_index: selectedOptionIndex,
    },
  });
}

export function fetchCurrentSession(
  opts: { cookieHeader?: string; signal?: AbortSignal } = {},
): Promise<AuthSessionResponse> {
  return requestJson<AuthSessionResponse>("/api/v1/auth/me", opts);
}

export function registerAccount(input: {
  email: string;
  display_name: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return requestJson<AuthSessionResponse>("/api/v1/auth/register", {
    method: "POST",
    body: input,
  });
}

export function loginAccount(input: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return requestJson<AuthSessionResponse>("/api/v1/auth/login", {
    method: "POST",
    body: input,
  });
}

export function logoutAccount(csrfToken: string): Promise<void> {
  return requestJson<void>("/api/v1/auth/logout", {
    method: "POST",
    csrfToken,
  });
}

export function logoutAllSessions(csrfToken: string): Promise<void> {
  return requestJson<void>("/api/v1/auth/logout-all", {
    method: "POST",
    csrfToken,
  });
}

export function updateProfileDisplayName(
  displayName: string,
  csrfToken: string,
): Promise<AuthSessionResponse> {
  return requestJson<AuthSessionResponse>("/api/v1/auth/me", {
    method: "PATCH",
    body: { display_name: displayName },
    csrfToken,
  });
}

export function changeAccountPassword(
  input: { current_password: string; new_password: string },
  csrfToken: string,
): Promise<AuthSessionResponse> {
  return requestJson<AuthSessionResponse>("/api/v1/auth/change-password", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function submitQuestionAttempt(
  questionId: string,
  selectedOptionIndex: number,
  csrfToken: string,
): Promise<AttemptSubmitResponse> {
  return requestJson<AttemptSubmitResponse>(
    `/api/v1/questions/${encodeURIComponent(questionId)}/attempts`,
    {
      method: "POST",
      body: { selected_option_index: selectedOptionIndex },
      csrfToken,
    },
  );
}

export function fetchProgressSummary(
  opts: { cookieHeader?: string; signal?: AbortSignal } = {},
): Promise<StudentProgressSummaryResponse> {
  return requestJson<StudentProgressSummaryResponse>(
    "/api/v1/me/progress",
    opts,
  );
}

export function fetchTopicProgress(
  topicSlug: string,
  opts: { cookieHeader?: string; signal?: AbortSignal } = {},
): Promise<SingleTopicProgressResponse> {
  return requestJson<SingleTopicProgressResponse>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}`,
    opts,
  );
}

export function updateTopicProgress(
  topicSlug: string,
  status: ProgressStatus,
  csrfToken: string,
): Promise<SingleTopicProgressResponse> {
  return requestJson<SingleTopicProgressResponse>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}`,
    {
      method: "PUT",
      body: { status },
      csrfToken,
    },
  );
}

export function fetchMyAttempts(
  opts: {
    topicSlug?: string;
    limit?: number;
    offset?: number;
    cookieHeader?: string;
    signal?: AbortSignal;
  } = {},
): Promise<AttemptHistoryResponse> {
  const params = new URLSearchParams();
  if (opts.topicSlug) params.set("topic_slug", opts.topicSlug);
  params.set("limit", String(opts.limit ?? 20));
  params.set("offset", String(opts.offset ?? 0));
  return requestJson<AttemptHistoryResponse>(
    `/api/v1/me/attempts?${params.toString()}`,
    {
      cookieHeader: opts.cookieHeader,
      signal: opts.signal,
    },
  );
}
