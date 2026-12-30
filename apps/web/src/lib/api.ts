import type {
  AuthSessionResponse,
  HealthResponse,
  SemesterListResponse,
  SpecializationListResponse,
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
} from "@kikiza/contracts";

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
  const internal = process.env.KIKIZA_API_INTERNAL_URL?.trim();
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

export function fetchSpecializations(
  signal?: AbortSignal,
): Promise<SpecializationListResponse> {
  return requestJson<SpecializationListResponse>(
    "/api/v1/curriculum/specializations",
    { signal },
  );
}

export function fetchSemesterSubjects(
  semesterId: string,
  optsOrSignal?:
    AbortSignal | { specialization?: string; signal?: AbortSignal },
): Promise<SubjectListResponse> {
  const signal =
    optsOrSignal instanceof AbortSignal ? optsOrSignal : optsOrSignal?.signal;
  const specialization =
    optsOrSignal instanceof AbortSignal
      ? undefined
      : optsOrSignal?.specialization;
  const qs = new URLSearchParams({ limit: "50", offset: "0" });
  if (specialization && specialization.trim()) {
    qs.set("specialization", specialization.trim());
  }
  return requestJson<SubjectListResponse>(
    `/api/v1/semesters/${encodeURIComponent(semesterId)}/subjects?${qs.toString()}`,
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
  selectedOptionIndex: number | null,
  extra?: {
    selectedOptionIndices?: number[];
    submittedNumerical?: number;
  },
): Promise<DemoCheckResponse> {
  return requestJson<DemoCheckResponse>("/api/v1/practice/check", {
    method: "POST",
    body: {
      question_id: questionId,
      ...(selectedOptionIndex !== null
        ? { selected_option_index: selectedOptionIndex }
        : {}),
      ...(extra?.selectedOptionIndices
        ? { selected_option_indices: extra.selectedOptionIndices }
        : {}),
      ...(extra?.submittedNumerical !== undefined
        ? { submitted_numerical: extra.submittedNumerical }
        : {}),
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
  selectedOptionIndex: number | null,
  csrfToken: string,
  extra?: {
    selectedOptionIndices?: number[];
    submittedNumerical?: number;
  },
): Promise<AttemptSubmitResponse> {
  return requestJson<AttemptSubmitResponse>(
    `/api/v1/questions/${encodeURIComponent(questionId)}/attempts`,
    {
      method: "POST",
      body: {
        ...(selectedOptionIndex !== null
          ? { selected_option_index: selectedOptionIndex }
          : {}),
        ...(extra?.selectedOptionIndices
          ? { selected_option_indices: extra.selectedOptionIndices }
          : {}),
        ...(extra?.submittedNumerical !== undefined
          ? { submitted_numerical: extra.submittedNumerical }
          : {}),
      },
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

export type IssueCategory =
  | "typo"
  | "incorrect_explanation"
  | "broken_example"
  | "missing_content"
  | "other";

export interface TopicBookmarkState {
  topic_slug: string;
  bookmarked: boolean;
}

export interface TopicNoteState {
  topic_slug: string;
  body_markdown: string;
  updated_at?: string | null;
}

export interface ContentIssueCreated {
  id: string;
  topic_slug: string;
  category: IssueCategory;
  status: "open" | "reviewed" | "resolved" | "dismissed";
  created_at: string;
}

export function fetchTopicBookmark(
  topicSlug: string,
  opts: { signal?: AbortSignal } = {},
): Promise<TopicBookmarkState> {
  return requestJson<TopicBookmarkState>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/bookmark`,
    opts,
  );
}

export function setTopicBookmark(
  topicSlug: string,
  bookmarked: boolean,
  csrfToken: string,
): Promise<TopicBookmarkState> {
  return requestJson<TopicBookmarkState>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/bookmark`,
    {
      method: bookmarked ? "PUT" : "DELETE",
      csrfToken,
    },
  );
}

export function fetchTopicNote(
  topicSlug: string,
  opts: { signal?: AbortSignal } = {},
): Promise<TopicNoteState> {
  return requestJson<TopicNoteState>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/note`,
    opts,
  );
}

export function saveTopicNote(
  topicSlug: string,
  bodyMarkdown: string,
  csrfToken: string,
): Promise<TopicNoteState> {
  return requestJson<TopicNoteState>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/note`,
    {
      method: "PUT",
      body: { body_markdown: bodyMarkdown },
      csrfToken,
    },
  );
}

export function reportTopicIssue(
  topicSlug: string,
  category: IssueCategory,
  description: string,
  csrfToken: string,
): Promise<ContentIssueCreated> {
  return requestJson<ContentIssueCreated>(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/report-issue`,
    {
      method: "POST",
      body: { category, description },
      csrfToken,
    },
  );
}

export interface CreatedRevisionCard {
  id: string;
  topic_slug: string;
  front_text: string;
  back_text: string;
  difficulty: "introductory" | "foundational" | "intermediate" | "advanced";
}

export function createRevisionCard(
  payload: {
    topic_slug: string;
    front_text: string;
    back_text: string;
    difficulty?: "introductory" | "foundational" | "intermediate" | "advanced";
  },
  csrfToken: string,
): Promise<CreatedRevisionCard> {
  return requestJson<CreatedRevisionCard>("/api/v1/revision/cards", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export interface BookmarkEntry {
  topic_id: string;
  topic_slug: string;
  topic_title: string;
  subject_slug: string;
  subject_title: string;
  semester_number: number;
  created_at: string;
}

export interface NoteSearchEntry {
  topic_slug: string;
  topic_title: string;
  subject_slug: string;
  subject_title: string;
  semester_number: number;
  body_markdown: string;
  updated_at: string;
}

export interface StudentAnalyticsData {
  total_topics: number;
  viewed_topics: number;
  completed_topics: number;
  total_attempts: number;
  correct_attempts: number;
  accuracy_pct: number | null;
  completed_assessments: number;
  unfinished_assessments: number;
  due_flashcards: number;
  total_reviews: number;
  semesters: {
    semester_number: number;
    total_topics: number;
    completed_topics: number;
  }[];
  subjects: {
    subject_slug: string;
    subject_code: string;
    subject_title: string;
    semester_number: number;
    total_topics: number;
    completed_topics: number;
  }[];
  weak_topics: {
    topic_slug: string;
    topic_title: string;
    subject_title: string;
    attempts: number;
    accuracy_pct: number;
  }[];
  recent_lessons: {
    topic_slug: string;
    topic_title: string;
    subject_slug: string;
    subject_title: string;
    status: ProgressStatus;
    scroll_pct: number;
    last_viewed_at: string;
  }[];
}

export function deleteTopicNote(
  topicSlug: string,
  csrfToken: string,
): Promise<{ topic_slug: string; deleted: boolean }> {
  return requestJson(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/note`,
    {
      method: "DELETE",
      csrfToken,
    },
  );
}

export function fetchBookmarks(
  opts: { signal?: AbortSignal } = {},
): Promise<{ items: BookmarkEntry[]; total: number }> {
  return requestJson("/api/v1/me/progress/bookmarks", opts);
}

export function searchMyNotes(
  query: string,
  opts: { signal?: AbortSignal } = {},
): Promise<{ items: NoteSearchEntry[]; total: number }> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
  return requestJson(`/api/v1/me/progress/notes${qs}`, opts);
}

export function saveReadingPosition(
  topicSlug: string,
  scrollPct: number,
  csrfToken: string,
): Promise<{ topic_slug: string; scroll_pct: number; last_viewed_at: string }> {
  return requestJson(
    `/api/v1/me/progress/topics/${encodeURIComponent(topicSlug)}/reading-position`,
    {
      method: "PUT",
      body: { scroll_pct: Math.max(0, Math.min(100, Math.round(scrollPct))) },
      csrfToken,
    },
  );
}

export function fetchStudentAnalytics(
  opts: { signal?: AbortSignal } = {},
): Promise<StudentAnalyticsData> {
  return requestJson("/api/v1/me/progress/analytics", opts);
}

export interface AcademicReviewItem {
  id: string;
  item_code: string;
  subject_code: string;
  unit_number: number | null;
  topic_id: string | null;
  current_interpretation: string;
  reason_for_uncertainty: string;
  proposed_resolution: string;
  review_status: "needs_review" | "approved" | "rejected";
  reviewer_note: string | null;
  reviewed_at: string | null;
  updated_at: string;
}

export interface AcademicReviewQueueData {
  items: AcademicReviewItem[];
  total: number;
  needs_review_count: number;
  approved_count: number;
  rejected_count: number;
}

export function fetchAcademicReviewQueue(
  opts: { status?: string; signal?: AbortSignal } = {},
): Promise<AcademicReviewQueueData> {
  const qs = opts.status ? `?status=${encodeURIComponent(opts.status)}` : "";
  return requestJson(`/api/v1/admin/academic-review-queue${qs}`, opts);
}

export function updateAcademicReviewItem(
  itemId: string,
  payload: {
    review_status: "needs_review" | "approved" | "rejected";
    reviewer_note?: string;
  },
  csrfToken: string,
): Promise<AcademicReviewItem> {
  return requestJson(
    `/api/v1/admin/academic-review-queue/${encodeURIComponent(itemId)}`,
    { method: "PATCH", body: payload, csrfToken },
  );
}
