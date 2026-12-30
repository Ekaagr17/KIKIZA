/**
 * Typed same-origin API client helpers for Cycle 2 product modules:
 * Gamification, Assessments, Revision/SM-2, Grounded AI Tutor, Admin RBAC,
 * Practice Hub / Mistake Bank, and F-06-safe Coding Exercises.
 */

import type {
  AchievementsListResponse,
  AdminCurriculumReviewItem,
  AdminCurriculumReviewListResponse,
  AdminCurriculumTopicListResponse,
  AdminOverviewResponse,
  AdminUserItem,
  AdminUserListResponse,
  AdminWorkerStatusResponse,
  AssessmentAnswerSubmission,
  AssessmentDetailResponse,
  AssessmentListResponse,
  AssessmentSessionDetailResponse,
  AssessmentSessionListResponse,
  AssessmentSessionStartResponse,
  AssessmentSubmitResponse,
  ChallengesListResponse,
  CodingExerciseDetail,
  CodingExerciseListResponse,
  CodingExerciseSubmitAccepted,
  CodingSubmissionListResponse,
  CodingSubmissionResponse,
  GamificationProfileResponse,
  LeaderboardResponse,
  MistakeBankResponse,
  PracticeCatalogResponse,
  ReviewCardResponse,
  ReviewHistoryResponse,
  RevisionCardListResponse,
  RevisionCardResponse,
  TutorQuestionResponse,
} from "@kikiza/contracts";
import { ApiError, getApiBaseUrl } from "./api";

async function req<T>(
  path: string,
  opts: {
    method?: "GET" | "POST" | "PATCH" | "PUT";
    body?: unknown;
    csrfToken?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.csrfToken) headers["X-CSRF-Token"] = opts.csrfToken;

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
    signal: opts.signal,
  });

  if (!res.ok) {
    let message = `API returned HTTP ${res.status} for ${path}`;
    let code = `http_${res.status}`;
    try {
      const payload = (await res.json()) as {
        error?: { code?: string; message?: string };
        detail?: string;
      };
      if (payload.error?.message) message = payload.error.message;
      else if (typeof payload.detail === "string") message = payload.detail;
      if (payload.error?.code) code = payload.error.code;
    } catch {
      // Keep fallback message for non-JSON errors.
    }
    throw new ApiError(res.status, message, code);
  }
  return (await res.json()) as T;
}

// --- Gamification ---
export const fetchGamificationMe = (signal?: AbortSignal) =>
  req<GamificationProfileResponse>("/api/v1/gamification/me", { signal });

export const updateGamificationPreferences = (
  leaderboardOptIn: boolean,
  csrfToken: string,
) =>
  req<GamificationProfileResponse>("/api/v1/gamification/me/preferences", {
    method: "PATCH",
    body: { leaderboard_opt_in: leaderboardOptIn },
    csrfToken,
  });

export const fetchAchievements = (signal?: AbortSignal) =>
  req<AchievementsListResponse>("/api/v1/gamification/achievements", {
    signal,
  });

export const fetchChallenges = (signal?: AbortSignal) =>
  req<ChallengesListResponse>("/api/v1/gamification/challenges", { signal });

export const fetchLeaderboard = (limit = 20, signal?: AbortSignal) =>
  req<LeaderboardResponse>(
    `/api/v1/gamification/leaderboard?limit=${encodeURIComponent(String(limit))}`,
    { signal },
  );

// --- Assessments ---
export const fetchAssessments = (signal?: AbortSignal) =>
  req<AssessmentListResponse>("/api/v1/assessments", { signal });

export const fetchAssessmentDetail = (slug: string, signal?: AbortSignal) =>
  req<AssessmentDetailResponse>(
    `/api/v1/assessments/${encodeURIComponent(slug)}`,
    { signal },
  );

export const startAssessmentSession = (slug: string, csrfToken: string) =>
  req<AssessmentSessionStartResponse>(
    `/api/v1/assessments/${encodeURIComponent(slug)}/sessions`,
    { method: "POST", csrfToken },
  );

export const fetchMyAssessmentSessions = (signal?: AbortSignal) =>
  req<AssessmentSessionListResponse>("/api/v1/assessments/sessions/me", {
    signal,
  });

export const fetchAssessmentSessionDetail = (
  sessionId: string,
  signal?: AbortSignal,
) =>
  req<AssessmentSessionDetailResponse>(
    `/api/v1/assessments/sessions/${encodeURIComponent(sessionId)}`,
    { signal },
  );

export const submitAssessmentSession = (
  sessionId: string,
  answers: AssessmentAnswerSubmission[],
  csrfToken: string,
) =>
  req<AssessmentSubmitResponse>(
    `/api/v1/assessments/sessions/${encodeURIComponent(sessionId)}/submit`,
    { method: "POST", body: { answers }, csrfToken },
  );

// --- Revision (SM-2) & Grounded AI Tutor ---
export const fetchRevisionCards = (topicSlug?: string, signal?: AbortSignal) =>
  req<RevisionCardListResponse>(
    topicSlug
      ? `/api/v1/revision/cards?topic_slug=${encodeURIComponent(topicSlug)}`
      : "/api/v1/revision/cards",
    { signal },
  );

export const fetchDueRevisionCards = (
  topicSlug?: string,
  signal?: AbortSignal,
) =>
  req<RevisionCardListResponse>(
    topicSlug
      ? `/api/v1/revision/due?topic_slug=${encodeURIComponent(topicSlug)}`
      : "/api/v1/revision/due",
    { signal },
  );

export const createRevisionCard = (
  input: {
    topic_slug: string;
    front_text: string;
    back_text: string;
    difficulty: "introductory" | "foundational" | "intermediate" | "advanced";
  },
  csrfToken: string,
) =>
  req<RevisionCardResponse>("/api/v1/revision/cards", {
    method: "POST",
    body: input,
    csrfToken,
  });

export const reviewRevisionCard = (
  cardId: string,
  quality: number,
  csrfToken: string,
) =>
  req<ReviewCardResponse>(
    `/api/v1/revision/cards/${encodeURIComponent(cardId)}/review`,
    { method: "POST", body: { quality }, csrfToken },
  );

export const fetchRevisionReviews = (limit = 30, signal?: AbortSignal) =>
  req<ReviewHistoryResponse>(
    `/api/v1/revision/reviews?limit=${encodeURIComponent(String(limit))}`,
    { signal },
  );

export const askGroundedTutor = (
  input: {
    topic_slug: string;
    question: string;
    student_code?: string;
  },
  csrfToken: string,
) =>
  req<TutorQuestionResponse>("/api/v1/ai/tutor", {
    method: "POST",
    body: input,
    csrfToken,
  });

// --- Admin RBAC ---
export const fetchAdminOverview = (signal?: AbortSignal) =>
  req<AdminOverviewResponse>("/api/v1/admin/overview", { signal });

export const fetchAdminCurriculumReviews = (
  limit = 25,
  offset = 0,
  signal?: AbortSignal,
) =>
  req<AdminCurriculumReviewListResponse>(
    `/api/v1/admin/curriculum/reviews?limit=${limit}&offset=${offset}`,
    { signal },
  );

export const fetchAdminWorkers = (signal?: AbortSignal) =>
  req<AdminWorkerStatusResponse>("/api/v1/admin/workers", { signal });

export const fetchAdminUsers = (limit = 25, offset = 0, signal?: AbortSignal) =>
  req<AdminUserListResponse>(
    `/api/v1/admin/users?limit=${limit}&offset=${offset}`,
    { signal },
  );

export const updateAdminUserStatus = (
  userId: string,
  isActive: boolean,
  csrfToken: string,
) =>
  req<AdminUserItem>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/status`,
    { method: "PATCH", body: { is_active: isActive }, csrfToken },
  );

export const fetchAdminTopics = (
  status?: string,
  limit = 50,
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (status) qs.set("status", status);
  return req<AdminCurriculumTopicListResponse>(
    `/api/v1/admin/curriculum/topics?${qs.toString()}`,
    { signal },
  );
};

export const updateAdminTopicStatus = (
  topicId: string,
  toStatus: "draft" | "needs_review" | "verified" | "approved" | "superseded",
  note: string | null,
  csrfToken: string,
) =>
  req<AdminCurriculumReviewItem>(
    `/api/v1/admin/curriculum/topics/${encodeURIComponent(topicId)}/status`,
    { method: "PATCH", body: { to_status: toStatus, note }, csrfToken },
  );

// --- Practice Hub & Mistake Bank ---
export const fetchPracticeCatalog = (
  opts: {
    difficulty?: string;
    topicSlug?: string;
    subjectSlug?: string;
    specialization?: string;
    limit?: number;
    offset?: number;
  } = {},
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams();
  if (opts.difficulty) qs.set("difficulty", opts.difficulty);
  if (opts.topicSlug) qs.set("topic_slug", opts.topicSlug);
  if (opts.subjectSlug) qs.set("subject_slug", opts.subjectSlug);
  if (opts.specialization) qs.set("specialization", opts.specialization);
  qs.set("limit", String(opts.limit ?? 50));
  qs.set("offset", String(opts.offset ?? 0));
  return req<PracticeCatalogResponse>(
    `/api/v1/practice/questions?${qs.toString()}`,
    { signal },
  );
};

export const fetchMyMistakes = (signal?: AbortSignal) =>
  req<MistakeBankResponse>("/api/v1/me/mistakes", { signal });

// --- Coding Exercises (F-06 Safe) ---
export const fetchCodingExercises = (
  topicSlug?: string,
  signal?: AbortSignal,
) =>
  req<CodingExerciseListResponse>(
    topicSlug
      ? `/api/v1/execution/exercises?topic_slug=${encodeURIComponent(topicSlug)}`
      : "/api/v1/execution/exercises",
    { signal },
  );

export const fetchCodingExerciseDetail = (
  exerciseId: string,
  signal?: AbortSignal,
) =>
  req<CodingExerciseDetail>(
    `/api/v1/execution/exercises/${encodeURIComponent(exerciseId)}`,
    { signal },
  );

export const submitCodingExercise = (
  exerciseId: string,
  sourceCode: string,
  csrfToken: string,
) =>
  req<CodingExerciseSubmitAccepted>(
    `/api/v1/execution/exercises/${encodeURIComponent(exerciseId)}/submit`,
    { method: "POST", body: { source_code: sourceCode }, csrfToken },
  );

export const gradeCodingExercise = (
  exerciseId: string,
  jobIds: string[],
  csrfToken: string,
) =>
  req<CodingSubmissionResponse>(
    `/api/v1/execution/exercises/${encodeURIComponent(exerciseId)}/grade`,
    { method: "POST", body: { job_ids: jobIds }, csrfToken },
  );

export const fetchCodingSubmissions = (
  exerciseId: string,
  signal?: AbortSignal,
) =>
  req<CodingSubmissionListResponse>(
    `/api/v1/execution/exercises/${encodeURIComponent(exerciseId)}/submissions`,
    { signal },
  );
