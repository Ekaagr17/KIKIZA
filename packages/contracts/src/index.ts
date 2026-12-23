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
export type SubjectListResponse = components["schemas"]["SubjectListResponse"];
export type TopicSummary = components["schemas"]["TopicSummary"];
export type UnitDetail = components["schemas"]["UnitDetail"];
export type SubjectDetailResponse =
  components["schemas"]["SubjectDetailResponse"];
export type PrerequisiteRef = components["schemas"]["PrerequisiteRef"];
export type ContentBlockResponse =
  components["schemas"]["ContentBlockResponse"];
export type ProvenanceSummary = components["schemas"]["ProvenanceSummary"];
export type TopicDetailResponse = components["schemas"]["TopicDetailResponse"];
