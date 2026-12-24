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
