import type { components, paths } from "./schema";

export type { components, paths };

export type HealthResponse = components["schemas"]["HealthResponse"];
export type DatabaseHealth = components["schemas"]["DatabaseHealth"];
export type ErrorResponse = components["schemas"]["ErrorResponse"];

export type CurriculumVersionSummary =
  components["schemas"]["CurriculumVersionSummary"];
export type SemesterSummary = components["schemas"]["SemesterSummary"];
export type SemesterListResponse =
  components["schemas"]["SemesterListResponse"];
export type SubjectSummary = components["schemas"]["SubjectSummary"];
export type SubjectKind = SubjectSummary["subject_kind"];
export type SubjectTrackType = SubjectSummary["subject_track_type"];
export type SpecializationSummary =
  components["schemas"]["SpecializationSummary"];
export type SpecializationListResponse =
  components["schemas"]["SpecializationListResponse"];
export type SubjectListResponse = components["schemas"]["SubjectListResponse"];
export type SubjectPrerequisiteRef =
  components["schemas"]["SubjectPrerequisiteRef"];
export type SubtopicSummary = components["schemas"]["SubtopicSummary"];
export type TopicSummary = components["schemas"]["TopicSummary"];
export type TopicArchetype = TopicSummary["topic_archetype"];
export type UnitDetail = components["schemas"]["UnitDetail"];
export type SubjectDetailResponse =
  components["schemas"]["SubjectDetailResponse"];
export type PrerequisiteRef = components["schemas"]["PrerequisiteRef"];
export type ContentBlockResponse =
  components["schemas"]["ContentBlockResponse"];
export type ProvenanceSummary = components["schemas"]["ProvenanceSummary"];
export type TopicDetailResponse = components["schemas"]["TopicDetailResponse"];

export type UserSummary = components["schemas"]["UserSummary"];
export type UserRole = UserSummary["role"];
export type AuthSessionResponse = components["schemas"]["AuthSessionResponse"];

export type PracticeQuestionPublic =
  components["schemas"]["PracticeQuestionPublic"];
export type PracticeQuestionListResponse =
  components["schemas"]["PracticeQuestionListResponse"];
export type DemoCheckResponse = components["schemas"]["DemoCheckResponse"];
export type AttemptSubmitResponse =
  components["schemas"]["AttemptSubmitResponse"];
export type AttemptHistoryItem = components["schemas"]["AttemptHistoryItem"];
export type AttemptHistoryResponse =
  components["schemas"]["AttemptHistoryResponse"];

export type TopicProgressItem = components["schemas"]["TopicProgressItem"];
export type ProgressStatus = TopicProgressItem["status"];
export type StudentProgressSummaryResponse =
  components["schemas"]["StudentProgressSummaryResponse"];
export type SingleTopicProgressResponse =
  components["schemas"]["SingleTopicProgressResponse"];

export type CreateExecutionJobRequest =
  components["schemas"]["CreateExecutionJobRequest"];
export type ExecutionJobAccepted =
  components["schemas"]["ExecutionJobAccepted"];
export type ExecutionJobDetail = components["schemas"]["ExecutionJobDetail"];
export type ExecutionLanguage = ExecutionJobDetail["language"];
export type ExecutionMode = ExecutionJobDetail["mode"];
export type ExecutionStatus = ExecutionJobDetail["status"];

export type GamificationProfileResponse =
  components["schemas"]["GamificationProfileResponse"];
export type GamificationPreferencesRequest =
  components["schemas"]["GamificationPreferencesRequest"];
export type AchievementItem = components["schemas"]["AchievementItem"];
export type AchievementsListResponse =
  components["schemas"]["AchievementsListResponse"];
export type ChallengeItem = components["schemas"]["ChallengeItem"];
export type ChallengesListResponse =
  components["schemas"]["ChallengesListResponse"];
export type LeaderboardEntry = components["schemas"]["LeaderboardEntry"];
export type LeaderboardResponse = components["schemas"]["LeaderboardResponse"];

export type AssessmentSummary = components["schemas"]["AssessmentSummary"];
export type AssessmentListResponse =
  components["schemas"]["AssessmentListResponse"];
export type AssessmentQuestionPublic =
  components["schemas"]["AssessmentQuestionPublic"];
export type AssessmentDetailResponse =
  components["schemas"]["AssessmentDetailResponse"];
export type AssessmentSessionStartResponse =
  components["schemas"]["AssessmentSessionStartResponse"];
export type AssessmentSessionSummary =
  components["schemas"]["AssessmentSessionSummary"];
export type AssessmentSessionListResponse =
  components["schemas"]["AssessmentSessionListResponse"];
export type AssessmentQuestionResult =
  components["schemas"]["AssessmentQuestionResult"];
export type AssessmentSessionDetailResponse =
  components["schemas"]["AssessmentSessionDetailResponse"];
export type AssessmentAnswerSubmission =
  components["schemas"]["AssessmentAnswerSubmission"];
export type AssessmentSubmitResponse =
  components["schemas"]["AssessmentSubmitResponse"];

export type RevisionCardStateResponse =
  components["schemas"]["RevisionCardStateResponse"];
export type RevisionCardResponse =
  components["schemas"]["RevisionCardResponse"];
export type RevisionCardListResponse =
  components["schemas"]["RevisionCardListResponse"];
export type ReviewCardResponse = components["schemas"]["ReviewCardResponse"];
export type ReviewHistoryItem = components["schemas"]["ReviewHistoryItem"];
export type ReviewHistoryResponse =
  components["schemas"]["ReviewHistoryResponse"];
export type TutorCitationResponse =
  components["schemas"]["TutorCitationResponse"];
export type TutorQuestionResponse =
  components["schemas"]["TutorQuestionResponse"];

export type AdminOverviewResponse =
  components["schemas"]["AdminOverviewResponse"];
export type AdminCurriculumReviewItem =
  components["schemas"]["AdminCurriculumReviewItem"];
export type AdminCurriculumReviewListResponse =
  components["schemas"]["AdminCurriculumReviewListResponse"];
export type AdminWorkerStatusItem =
  components["schemas"]["AdminWorkerStatusItem"];
export type AdminWorkerStatusResponse =
  components["schemas"]["AdminWorkerStatusResponse"];
export type AdminUserItem = components["schemas"]["AdminUserItem"];
export type AdminUserListResponse =
  components["schemas"]["AdminUserListResponse"];
export type AdminCurriculumTopicItem =
  components["schemas"]["AdminCurriculumTopicItem"];
export type AdminCurriculumTopicListResponse =
  components["schemas"]["AdminCurriculumTopicListResponse"];

export type PracticeCatalogItem = components["schemas"]["PracticeCatalogItem"];
export type PracticeCatalogResponse =
  components["schemas"]["PracticeCatalogResponse"];
export type MistakeItem = components["schemas"]["MistakeItem"];
export type MistakeBankResponse = components["schemas"]["MistakeBankResponse"];

export type CodingSampleTestPublic =
  components["schemas"]["CodingSampleTestPublic"];
export type CodingExerciseSummary =
  components["schemas"]["CodingExerciseSummary"];
export type CodingExerciseListResponse =
  components["schemas"]["CodingExerciseListResponse"];
export type CodingExerciseDetail =
  components["schemas"]["CodingExerciseDetail"];
export type CodingExerciseSubmitAccepted =
  components["schemas"]["CodingExerciseSubmitAccepted"];
export type CodingTestResultPublic =
  components["schemas"]["CodingTestResultPublic"];
export type CodingSubmissionResponse =
  components["schemas"]["CodingSubmissionResponse"];
export type CodingSubmissionListResponse =
  components["schemas"]["CodingSubmissionListResponse"];
