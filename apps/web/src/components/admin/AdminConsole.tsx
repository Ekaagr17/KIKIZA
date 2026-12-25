"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type {
  AdminCurriculumReviewListResponse,
  AdminCurriculumTopicItem,
  AdminCurriculumTopicListResponse,
  AdminOverviewResponse,
  AdminUserItem,
  AdminUserListResponse,
  AdminWorkerStatusResponse,
  UserSummary,
} from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import {
  fetchAdminCurriculumReviews,
  fetchAdminOverview,
  fetchAdminTopics,
  fetchAdminUsers,
  fetchAdminWorkers,
  updateAdminTopicStatus,
  updateAdminUserStatus,
} from "@/lib/cycle2-api";
import styles from "./admin.module.css";

type AdminTab = "overview" | "reviews" | "content" | "workers" | "users";

type TopicReviewStatus =
  "draft" | "needs_review" | "verified" | "approved" | "superseded";

const TOPIC_STATUS_OPTIONS: TopicReviewStatus[] = [
  "draft",
  "needs_review",
  "verified",
  "approved",
  "superseded",
];

const REVIEWS_PAGE_SIZE = 25;
const USERS_PAGE_SIZE = 25;
const TOPICS_LIMIT = 100;

interface FeedbackMessage {
  kind: "ok" | "err";
  text: string;
}

interface TopicDraftEdit {
  toStatus: TopicReviewStatus;
  note: string;
}

function isTopicReviewStatus(value: string): value is TopicReviewStatus {
  return (TOPIC_STATUS_OPTIONS as string[]).includes(value);
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "approved":
    case "verified":
      return `${styles.badge} ${styles.badgeOk}`;
    case "needs_review":
      return `${styles.badge} ${styles.badgeWarn}`;
    case "draft":
      return `${styles.badge} ${styles.badgeNeutral}`;
    case "superseded":
      return `${styles.badge} ${styles.badgeErr}`;
    default:
      return `${styles.badge} ${styles.badgeNeutral}`;
  }
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return "Request failed. Please try again.";
}

function buildInitialDrafts(
  items: AdminCurriculumTopicItem[],
  prev: Record<string, TopicDraftEdit>,
): Record<string, TopicDraftEdit> {
  const next: Record<string, TopicDraftEdit> = {};
  for (const topic of items) {
    const fallbackStatus: TopicReviewStatus = isTopicReviewStatus(topic.status)
      ? topic.status
      : "draft";
    next[topic.id] = prev[topic.id] ?? {
      toStatus: fallbackStatus,
      note: "",
    };
  }
  return next;
}

function SignedOutCard({ expired }: { expired: boolean }) {
  return (
    <section className={styles.accessWrap} aria-labelledby="admin-signin-h">
      <div className={`${styles.accessCard} ${styles.accessCardAuth}`}>
        <p className="eyebrow">Authentication Required</p>
        <h1 id="admin-signin-h" className={styles.accessTitle}>
          Sign in to access the Admin Console
        </h1>
        <p className={styles.accessCopy}>
          {expired
            ? "Your session is no longer valid. Sign in again with an administrator account to continue."
            : "Operational metrics, curriculum governance, worker safety gates, and user management require an authenticated administrator session verified by the backend."}
        </p>
        <div className={styles.accessActions}>
          <Link
            href="/login?next=/admin"
            className="action-button action-primary"
          >
            Sign in as administrator
          </Link>
          <Link href="/" className="action-button">
            Return to overview
          </Link>
        </div>
      </div>
    </section>
  );
}

function AccessDeniedCard({ email }: { email: string }) {
  return (
    <section className={styles.accessWrap} aria-labelledby="admin-denied-h">
      <div className={`${styles.accessCard} ${styles.accessCardForbidden}`}>
        <p className="eyebrow">HTTP 403 · RBAC Enforced</p>
        <h1 id="admin-denied-h" className={styles.accessTitle}>
          Access Denied — Administrator privileges required
        </h1>
        <p className={styles.accessCopy}>
          Your current account ({email}) does not have administrator
          permissions. All <span className="inline-code">/api/v1/admin/*</span>{" "}
          endpoints enforce role-based access control on the server.
        </p>
        <div className={styles.accessActions}>
          <Link href="/dashboard" className="action-button action-primary">
            Go to Dashboard
          </Link>
          <Link href="/learn" className="action-button">
            Browse Semesters
          </Link>
        </div>
      </div>
    </section>
  );
}

export function AdminConsole() {
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  if (authLoading) {
    return (
      <section className={styles.console} aria-busy="true">
        <div className="page-intro">
          <p className="eyebrow">Operations &amp; Governance</p>
          <h1 className="page-title">Admin Console</h1>
          <p className="hero-copy">Verifying administrator session…</p>
        </div>
        <div className={styles.loadingGrid}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={styles.skeletonCard}>
              <div className={styles.skeletonBar} />
              <div className={styles.skeletonBarLg} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!user) {
    return <SignedOutCard expired={false} />;
  }

  if (user.role !== "admin") {
    return <AccessDeniedCard email={user.email} />;
  }

  // Keying by identity guarantees all privileged state resets cleanly on user/role change.
  return (
    <AdminConsoleInner
      key={`${user.id}:${user.role}`}
      user={user}
      csrfToken={csrfToken}
    />
  );
}

interface AdminConsoleInnerProps {
  user: UserSummary;
  csrfToken: string | null;
}

function AdminConsoleInner({ user, csrfToken }: AdminConsoleInnerProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [serverForbidden, setServerForbidden] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Overview state
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewRefreshing, setOverviewRefreshing] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Audit Log state
  const [reviews, setReviews] =
    useState<AdminCurriculumReviewListResponse | null>(null);
  const [reviewsOffset, setReviewsOffset] = useState(0);
  const [reviewsRefreshing, setReviewsRefreshing] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  // Content Management state
  const [topicStatusFilter, setTopicStatusFilter] = useState<string>("");
  const [topics, setTopics] = useState<AdminCurriculumTopicListResponse | null>(
    null,
  );
  const [topicsRefreshing, setTopicsRefreshing] = useState(false);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [topicDrafts, setTopicDrafts] = useState<
    Record<string, TopicDraftEdit>
  >({});
  const [savingTopicId, setSavingTopicId] = useState<string | null>(null);
  const [contentFeedback, setContentFeedback] =
    useState<FeedbackMessage | null>(null);

  // Workers state
  const [workers, setWorkers] = useState<AdminWorkerStatusResponse | null>(
    null,
  );
  const [workersRefreshing, setWorkersRefreshing] = useState(false);
  const [workersError, setWorkersError] = useState<string | null>(null);

  // Users state
  const [usersData, setUsersData] = useState<AdminUserListResponse | null>(
    null,
  );
  const [usersOffset, setUsersOffset] = useState(0);
  const [usersRefreshing, setUsersRefreshing] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [usersFeedback, setUsersFeedback] = useState<FeedbackMessage | null>(
    null,
  );

  const clearPrivilegedState = useCallback(() => {
    setOverview(null);
    setReviews(null);
    setTopics(null);
    setWorkers(null);
    setUsersData(null);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setServerForbidden(true);
          clearPrivilegedState();
          return true;
        }
        if (err.status === 401) {
          setSessionExpired(true);
          clearPrivilegedState();
          return true;
        }
      }
      return false;
    },
    [clearPrivilegedState],
  );

  const refreshOverview = useCallback(async () => {
    setOverviewRefreshing(true);
    setOverviewError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
    } catch (err) {
      if (!handleAuthError(err)) setOverviewError(getErrorMessage(err));
    } finally {
      setOverviewRefreshing(false);
    }
  }, [handleAuthError]);

  const refreshReviews = useCallback(
    async (offset: number) => {
      setReviewsRefreshing(true);
      setReviewsError(null);
      try {
        const data = await fetchAdminCurriculumReviews(
          REVIEWS_PAGE_SIZE,
          offset,
        );
        setReviews(data);
      } catch (err) {
        if (!handleAuthError(err)) setReviewsError(getErrorMessage(err));
      } finally {
        setReviewsRefreshing(false);
      }
    },
    [handleAuthError],
  );

  const refreshTopics = useCallback(
    async (statusFilter: string) => {
      setTopicsRefreshing(true);
      setTopicsError(null);
      try {
        const data = await fetchAdminTopics(
          statusFilter || undefined,
          TOPICS_LIMIT,
        );
        setTopics(data);
        setTopicDrafts((prev) => buildInitialDrafts(data.items, prev));
      } catch (err) {
        if (!handleAuthError(err)) setTopicsError(getErrorMessage(err));
      } finally {
        setTopicsRefreshing(false);
      }
    },
    [handleAuthError],
  );

  const refreshWorkers = useCallback(async () => {
    setWorkersRefreshing(true);
    setWorkersError(null);
    try {
      const data = await fetchAdminWorkers();
      setWorkers(data);
    } catch (err) {
      if (!handleAuthError(err)) setWorkersError(getErrorMessage(err));
    } finally {
      setWorkersRefreshing(false);
    }
  }, [handleAuthError]);

  const refreshUsers = useCallback(
    async (offset: number) => {
      setUsersRefreshing(true);
      setUsersError(null);
      try {
        const data = await fetchAdminUsers(USERS_PAGE_SIZE, offset);
        setUsersData(data);
      } catch (err) {
        if (!handleAuthError(err)) setUsersError(getErrorMessage(err));
      } finally {
        setUsersRefreshing(false);
      }
    },
    [handleAuthError],
  );

  const canLoadAdminData = !serverForbidden && !sessionExpired;

  // Initial overview fetch on mount (verifies RBAC with backend immediately).
  useEffect(() => {
    if (!canLoadAdminData) return;
    const controller = new AbortController();
    fetchAdminOverview(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOverview(data);
        setOverviewError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (!handleAuthError(err)) setOverviewError(getErrorMessage(err));
      });
    return () => controller.abort();
  }, [canLoadAdminData, handleAuthError]);

  // Tab-scoped fetches (state updated strictly inside async callbacks).
  useEffect(() => {
    if (!canLoadAdminData) return;
    const controller = new AbortController();

    if (activeTab === "reviews") {
      fetchAdminCurriculumReviews(
        REVIEWS_PAGE_SIZE,
        reviewsOffset,
        controller.signal,
      )
        .then((data) => {
          if (controller.signal.aborted) return;
          setReviews(data);
          setReviewsError(null);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (!handleAuthError(err)) setReviewsError(getErrorMessage(err));
        });
    } else if (activeTab === "content") {
      fetchAdminTopics(
        topicStatusFilter || undefined,
        TOPICS_LIMIT,
        controller.signal,
      )
        .then((data) => {
          if (controller.signal.aborted) return;
          setTopics(data);
          setTopicsError(null);
          setTopicDrafts((prev) => buildInitialDrafts(data.items, prev));
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (!handleAuthError(err)) setTopicsError(getErrorMessage(err));
        });
    } else if (activeTab === "workers") {
      fetchAdminWorkers(controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setWorkers(data);
          setWorkersError(null);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (!handleAuthError(err)) setWorkersError(getErrorMessage(err));
        });
    } else if (activeTab === "users") {
      fetchAdminUsers(USERS_PAGE_SIZE, usersOffset, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setUsersData(data);
          setUsersError(null);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (!handleAuthError(err)) setUsersError(getErrorMessage(err));
        });
    }

    return () => controller.abort();
  }, [
    canLoadAdminData,
    activeTab,
    reviewsOffset,
    topicStatusFilter,
    usersOffset,
    handleAuthError,
  ]);

  function getTopicDraft(topic: AdminCurriculumTopicItem): TopicDraftEdit {
    const existing = topicDrafts[topic.id];
    if (existing) return existing;
    return {
      toStatus: isTopicReviewStatus(topic.status) ? topic.status : "draft",
      note: "",
    };
  }

  function updateDraft(
    topic: AdminCurriculumTopicItem,
    patch: Partial<TopicDraftEdit>,
  ) {
    const current = getTopicDraft(topic);
    setTopicDrafts((prev) => ({
      ...prev,
      [topic.id]: { ...current, ...patch },
    }));
  }

  async function handleTopicStatusSubmit(
    topic: AdminCurriculumTopicItem,
    e: React.FormEvent,
  ) {
    e.preventDefault();
    setContentFeedback(null);
    if (!csrfToken) {
      setContentFeedback({
        kind: "err",
        text: "Missing CSRF token. Refresh the page or sign in again before making changes.",
      });
      return;
    }

    const draft = getTopicDraft(topic);
    const trimmedNote = draft.note.trim();
    if (draft.toStatus === topic.status && trimmedNote.length === 0) {
      return;
    }

    setSavingTopicId(topic.id);
    try {
      const event = await updateAdminTopicStatus(
        topic.id,
        draft.toStatus,
        trimmedNote.length > 0 ? trimmedNote : null,
        csrfToken,
      );
      setTopicDrafts((prev) => ({
        ...prev,
        [topic.id]: { toStatus: draft.toStatus, note: "" },
      }));
      setContentFeedback({
        kind: "ok",
        text: `Recorded audit event for "${topic.title}": ${event.from_status ?? "none"} → ${event.to_status}.`,
      });
      await Promise.all([
        refreshTopics(topicStatusFilter),
        refreshOverview(),
        refreshReviews(0),
      ]);
      setReviewsOffset(0);
    } catch (err) {
      if (!handleAuthError(err)) {
        setContentFeedback({ kind: "err", text: getErrorMessage(err) });
      }
    } finally {
      setSavingTopicId(null);
    }
  }

  async function handleUserStatusToggle(target: AdminUserItem) {
    setUsersFeedback(null);
    if (target.id === user.id) {
      setUsersFeedback({
        kind: "err",
        text: "Administrators cannot deactivate their own active account.",
      });
      return;
    }
    if (!csrfToken) {
      setUsersFeedback({
        kind: "err",
        text: "Missing CSRF token. Refresh the page or sign in again before making changes.",
      });
      return;
    }

    const nextActive = !target.is_active;
    setUpdatingUserId(target.id);
    try {
      const updated = await updateAdminUserStatus(
        target.id,
        nextActive,
        csrfToken,
      );
      setUsersData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === updated.id ? updated : item,
          ),
        };
      });
      setUsersFeedback({
        kind: "ok",
        text: `${updated.display_name} (${updated.email}) is now ${updated.is_active ? "active" : "inactive"}.`,
      });
      void refreshOverview();
    } catch (err) {
      if (!handleAuthError(err)) {
        setUsersFeedback({ kind: "err", text: getErrorMessage(err) });
      }
    } finally {
      setUpdatingUserId(null);
    }
  }

  if (sessionExpired) {
    return <SignedOutCard expired={true} />;
  }

  if (serverForbidden) {
    return <AccessDeniedCard email={user.email} />;
  }

  const overviewLoading =
    overviewRefreshing || (overview === null && overviewError === null);
  const reviewsLoading =
    reviewsRefreshing || (reviews === null && reviewsError === null);
  const topicsLoading =
    topicsRefreshing || (topics === null && topicsError === null);
  const workersLoading =
    workersRefreshing || (workers === null && workersError === null);
  const usersLoading =
    usersRefreshing || (usersData === null && usersError === null);

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: "overview", label: "Overview" },
    {
      id: "reviews",
      label: "Curriculum Review Audit Log",
      count: reviews?.total,
    },
    {
      id: "content",
      label: "Content Management",
      count: topics?.total ?? overview?.total_topics,
    },
    {
      id: "workers",
      label: "Workers & Safety Gates",
      count: workers?.workers.length ?? overview?.active_workers,
    },
    {
      id: "users",
      label: "User Management",
      count: usersData?.total ?? overview?.total_users,
    },
  ];

  const reviewsStart = reviews && reviews.total > 0 ? reviewsOffset + 1 : 0;
  const reviewsEnd = reviews
    ? Math.min(reviewsOffset + reviews.items.length, reviews.total)
    : 0;
  const usersStart = usersData && usersData.total > 0 ? usersOffset + 1 : 0;
  const usersEnd = usersData
    ? Math.min(usersOffset + usersData.items.length, usersData.total)
    : 0;

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const order: AdminTab[] = [
      "overview",
      "reviews",
      "content",
      "workers",
      "users",
    ];
    const idx = order.indexOf(activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = order[(idx + 1) % order.length];
      if (next) {
        setActiveTab(next);
        document.getElementById(`admin-tab-${next}`)?.focus();
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = order[(idx - 1 + order.length) % order.length];
      if (prev) {
        setActiveTab(prev);
        document.getElementById(`admin-tab-${prev}`)?.focus();
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = order[0];
      if (first) {
        setActiveTab(first);
        document.getElementById(`admin-tab-${first}`)?.focus();
      }
    } else if (e.key === "End") {
      e.preventDefault();
      const last = order[order.length - 1];
      if (last) {
        setActiveTab(last);
        document.getElementById(`admin-tab-${last}`)?.focus();
      }
    }
  }

  return (
    <section className={styles.console}>
      <div className="page-intro">
        <div className={styles.headerRow}>
          <div>
            <p className="eyebrow">Operations &amp; Governance</p>
            <h1 className="page-title">Admin Console</h1>
            <p className="hero-copy">
              Live oversight backed by server-verified RBAC, append-only
              curriculum audit records, and execution safety gates.
            </p>
          </div>
          <div className={styles.headerMeta}>
            <span className={styles.roleChip}>admin: {user.display_name}</span>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div
        className={styles.tabBar}
        role="tablist"
        aria-label="Admin console sections"
        onKeyDown={handleTabKeyDown}
      >
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`admin-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`admin-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={
                selected
                  ? `${styles.tabButton} ${styles.tabActive}`
                  : styles.tabButton
              }
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span className={styles.tabCount}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview */}
      {activeTab === "overview" && (
        <div
          id="admin-panel-overview"
          role="tabpanel"
          aria-labelledby="admin-tab-overview"
          className={styles.panel}
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 className="section-title">System Overview</h2>
              <p className={styles.panelSubtitle}>
                Counts and safety-gate status fetched live from{" "}
                <span className="inline-code">/api/v1/admin/overview</span>.
              </p>
            </div>
            <button
              type="button"
              className={`action-button ${styles.smallButton}`}
              onClick={() => void refreshOverview()}
              disabled={overviewRefreshing}
            >
              {overviewRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {overviewError && (
            <div
              className={`${styles.banner} ${styles.bannerErr}`}
              role="alert"
            >
              <div className={styles.bannerBody}>
                <p className={styles.bannerTitle}>Failed to load overview</p>
                <p className={styles.bannerText}>{overviewError}</p>
              </div>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshOverview()}
              >
                Retry
              </button>
            </div>
          )}

          {overviewLoading && !overview && (
            <div className={styles.loadingGrid} aria-busy="true">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div key={i} className={styles.skeletonCard}>
                  <div className={styles.skeletonBar} />
                  <div className={styles.skeletonBarLg} />
                </div>
              ))}
            </div>
          )}

          {overview && (
            <>
              <div
                className={`${styles.banner} ${
                  overview.execution_enabled
                    ? styles.bannerWarn
                    : styles.bannerOk
                }`}
                role="status"
              >
                <div className={styles.bannerBody}>
                  <p className={styles.bannerTitle}>
                    Execution Safety Gate:{" "}
                    {overview.execution_enabled
                      ? "PRAXIS_EXECUTION_ENABLED is TRUE"
                      : "PRAXIS_EXECUTION_ENABLED is FALSE (Fail-Closed)"}
                  </p>
                  <p className={styles.bannerText}>
                    {overview.execution_enabled
                      ? "Sandbox execution jobs are permitted by server configuration. Verify hardened runtime isolation in the Workers & Safety Gates tab before allowing untrusted traffic."
                      : "Untrusted code execution is disabled at the server gate. The FastAPI process never executes student code on the host."}
                  </p>
                </div>
                <span
                  className={`${styles.bannerFlag} ${
                    overview.execution_enabled
                      ? styles.badgeWarn
                      : styles.badgeOk
                  }`}
                >
                  execution_enabled={String(overview.execution_enabled)}
                </span>
              </div>

              <div className={styles.metricsGrid}>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Total Users</span>
                  <span className={styles.metricValue}>
                    {overview.total_users}
                  </span>
                  <span className={styles.metricHint}>Registered accounts</span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Active Users</span>
                  <span className={styles.metricValue}>
                    {overview.active_users}
                  </span>
                  <span className={styles.metricHint}>
                    Accounts with is_active = true
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Total Subjects</span>
                  <span className={styles.metricValue}>
                    {overview.total_subjects}
                  </span>
                  <span className={styles.metricHint}>
                    Across curriculum semesters
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Total Topics</span>
                  <span className={styles.metricValue}>
                    {overview.total_topics}
                  </span>
                  <span className={styles.metricHint}>All topic records</span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Published Topics</span>
                  <span className={styles.metricValue}>
                    {overview.published_topics}
                  </span>
                  <span className={styles.metricHint}>Status: approved</span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Pending Review</span>
                  <span className={styles.metricValue}>
                    {overview.pending_review_topics}
                  </span>
                  <span className={styles.metricHint}>
                    Status: draft or needs_review
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Execution Jobs</span>
                  <span className={styles.metricValue}>
                    {overview.total_execution_jobs}
                  </span>
                  <span className={styles.metricHint}>
                    Recorded job submissions
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Active Workers</span>
                  <span className={styles.metricValue}>
                    {overview.active_workers}
                  </span>
                  <span className={styles.metricHint}>
                    Fresh heartbeat within TTL
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Curriculum Review Audit Log */}
      {activeTab === "reviews" && (
        <div
          id="admin-panel-reviews"
          role="tabpanel"
          aria-labelledby="admin-tab-reviews"
          className={styles.panel}
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 className="section-title">Curriculum Review Audit Log</h2>
              <p className={styles.panelSubtitle}>
                Append-only history of curriculum status transitions recorded by
                reviewers.
              </p>
            </div>
            <button
              type="button"
              className={`action-button ${styles.smallButton}`}
              onClick={() => void refreshReviews(reviewsOffset)}
              disabled={reviewsRefreshing}
            >
              {reviewsRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {reviewsError && (
            <div
              className={`${styles.banner} ${styles.bannerErr}`}
              role="alert"
            >
              <div className={styles.bannerBody}>
                <p className={styles.bannerTitle}>Failed to load audit log</p>
                <p className={styles.bannerText}>{reviewsError}</p>
              </div>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshReviews(reviewsOffset)}
              >
                Retry
              </button>
            </div>
          )}

          {reviewsLoading && !reviews && (
            <div className="empty-state" aria-busy="true">
              <p className="muted-note">Loading curriculum review events…</p>
            </div>
          )}

          {reviews && reviews.items.length === 0 && (
            <div className="empty-state">
              <p className="muted-note">
                No curriculum review events have been recorded yet. Transition a
                topic in Content Management to append the first audit entry.
              </p>
            </div>
          )}

          {reviews && reviews.items.length > 0 && (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Entity</th>
                      <th scope="col">Transition</th>
                      <th scope="col">Reviewer</th>
                      <th scope="col">Note</th>
                      <th scope="col">Recorded At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className={styles.badge}>
                            {item.entity_type}
                          </span>
                          <span className={styles.secondaryLine}>
                            {item.entity_id}
                          </span>
                        </td>
                        <td>
                          <span className={styles.badgeRow}>
                            <span
                              className={statusBadgeClass(
                                item.from_status ?? "none",
                              )}
                            >
                              {item.from_status
                                ? formatStatusLabel(item.from_status)
                                : "none"}
                            </span>
                            <span
                              className={styles.transitionArrow}
                              aria-hidden="true"
                            >
                              →
                            </span>
                            <span className={statusBadgeClass(item.to_status)}>
                              {formatStatusLabel(item.to_status)}
                            </span>
                          </span>
                        </td>
                        <td className={styles.monoCell}>
                          {item.reviewer_label}
                        </td>
                        <td className={styles.noteCell}>
                          {item.note ? (
                            item.note
                          ) : (
                            <span className="muted-inline">—</span>
                          )}
                        </td>
                        <td className={styles.monoCell}>
                          {formatDateTime(item.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.paginationBar}>
                <span>
                  Showing {reviewsStart}–{reviewsEnd} of {reviews.total} events
                </span>
                <div className={styles.paginationActions}>
                  <button
                    type="button"
                    className={`action-button ${styles.smallButton}`}
                    disabled={reviewsOffset === 0 || reviewsRefreshing}
                    onClick={() =>
                      setReviewsOffset((o) =>
                        Math.max(0, o - REVIEWS_PAGE_SIZE),
                      )
                    }
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={`action-button ${styles.smallButton}`}
                    disabled={
                      reviewsOffset + REVIEWS_PAGE_SIZE >= reviews.total ||
                      reviewsRefreshing
                    }
                    onClick={() =>
                      setReviewsOffset((o) => o + REVIEWS_PAGE_SIZE)
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: Content Management */}
      {activeTab === "content" && (
        <div
          id="admin-panel-content"
          role="tabpanel"
          aria-labelledby="admin-tab-content"
          className={styles.panel}
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 className="section-title">Content Management</h2>
              <p className={styles.panelSubtitle}>
                Review topic status across semesters. Every transition writes an
                append-only audit log entry protected by CSRF.
              </p>
            </div>
            <div className={styles.toolbar}>
              <label
                htmlFor="topic-status-filter"
                className={styles.filterLabel}
              >
                Status
              </label>
              <select
                id="topic-status-filter"
                className={styles.selectInput}
                value={topicStatusFilter}
                onChange={(e) => {
                  setContentFeedback(null);
                  setTopicsError(null);
                  setTopicStatusFilter(e.target.value);
                }}
              >
                <option value="">All statuses</option>
                {TOPIC_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshTopics(topicStatusFilter)}
                disabled={topicsRefreshing}
              >
                {topicsRefreshing ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </div>

          {contentFeedback && (
            <div
              className={`${styles.feedback} ${
                contentFeedback.kind === "ok"
                  ? styles.feedbackOk
                  : styles.feedbackErr
              }`}
              role="status"
            >
              {contentFeedback.text}
            </div>
          )}

          {topicsError && (
            <div
              className={`${styles.banner} ${styles.bannerErr}`}
              role="alert"
            >
              <div className={styles.bannerBody}>
                <p className={styles.bannerTitle}>Failed to load topics</p>
                <p className={styles.bannerText}>{topicsError}</p>
              </div>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshTopics(topicStatusFilter)}
              >
                Retry
              </button>
            </div>
          )}

          {topicsLoading && !topics && (
            <div className="empty-state" aria-busy="true">
              <p className="muted-note">Loading curriculum topics…</p>
            </div>
          )}

          {topics && topics.items.length === 0 && (
            <div className="empty-state">
              <p className="muted-note">
                {topicStatusFilter
                  ? `No topics currently match status "${formatStatusLabel(topicStatusFilter)}".`
                  : "No curriculum topics found."}
              </p>
            </div>
          )}

          {topics && topics.items.length > 0 && (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Sem</th>
                      <th scope="col">Subject</th>
                      <th scope="col">Topic &amp; Slug</th>
                      <th scope="col">Current Status</th>
                      <th scope="col">Status Transition &amp; Audit Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topics.items.map((topic) => {
                      const draft = getTopicDraft(topic);
                      const isSaving = savingTopicId === topic.id;
                      const isUnchanged =
                        draft.toStatus === topic.status &&
                        draft.note.trim().length === 0;
                      return (
                        <tr key={topic.id}>
                          <td className={styles.monoCell}>
                            Sem {topic.semester_number}
                          </td>
                          <td>
                            <span className={styles.primaryCell}>
                              {topic.subject_title}
                            </span>
                            <span className={styles.secondaryLine}>
                              {topic.subject_slug}
                            </span>
                          </td>
                          <td>
                            <div className={styles.badgeRow}>
                              <span className={styles.primaryCell}>
                                {topic.title}
                              </span>
                              {topic.is_demo && (
                                <span
                                  className={`${styles.badge} ${styles.badgeWarn}`}
                                >
                                  Demo
                                </span>
                              )}
                            </div>
                            <span className={styles.secondaryLine}>
                              {topic.slug}
                            </span>
                          </td>
                          <td>
                            <span className={statusBadgeClass(topic.status)}>
                              {formatStatusLabel(topic.status)}
                            </span>
                            <span className={styles.secondaryLine}>
                              {formatDateTime(topic.updated_at)}
                            </span>
                          </td>
                          <td>
                            <form
                              className={styles.transitionForm}
                              onSubmit={(e) =>
                                void handleTopicStatusSubmit(topic, e)
                              }
                            >
                              <label
                                htmlFor={`status-${topic.id}`}
                                className="sr-only"
                              >
                                Target status for {topic.title}
                              </label>
                              <select
                                id={`status-${topic.id}`}
                                className={styles.selectInput}
                                value={draft.toStatus}
                                disabled={isSaving}
                                onChange={(e) =>
                                  updateDraft(topic, {
                                    toStatus: e.target
                                      .value as TopicReviewStatus,
                                  })
                                }
                              >
                                {TOPIC_STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>
                                    {formatStatusLabel(st)}
                                  </option>
                                ))}
                              </select>
                              <label
                                htmlFor={`note-${topic.id}`}
                                className="sr-only"
                              >
                                Review note for {topic.title}
                              </label>
                              <input
                                id={`note-${topic.id}`}
                                type="text"
                                className={styles.noteInput}
                                placeholder="Optional review note"
                                maxLength={500}
                                value={draft.note}
                                disabled={isSaving}
                                onChange={(e) =>
                                  updateDraft(topic, { note: e.target.value })
                                }
                              />
                              <button
                                type="submit"
                                className={`action-button action-primary ${styles.smallButton}`}
                                disabled={isSaving || isUnchanged}
                              >
                                {isSaving ? "Saving…" : "Update"}
                              </button>
                            </form>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className={styles.paginationBar}>
                <span>
                  Showing {topics.items.length} of {topics.total} topics
                  {topics.total > topics.items.length
                    ? " (narrow by status filter to inspect more)"
                    : ""}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: Workers & Safety Gates */}
      {activeTab === "workers" && (
        <div
          id="admin-panel-workers"
          role="tabpanel"
          aria-labelledby="admin-tab-workers"
          className={styles.panel}
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 className="section-title">
                Worker Status &amp; Safety Gates
              </h2>
              <p className={styles.panelSubtitle}>
                Authoritative execution gate flags, job queue counts, and
                isolated worker heartbeats.
              </p>
            </div>
            <button
              type="button"
              className={`action-button ${styles.smallButton}`}
              onClick={() => void refreshWorkers()}
              disabled={workersRefreshing}
            >
              {workersRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {workersError && (
            <div
              className={`${styles.banner} ${styles.bannerErr}`}
              role="alert"
            >
              <div className={styles.bannerBody}>
                <p className={styles.bannerTitle}>
                  Failed to load worker status
                </p>
                <p className={styles.bannerText}>{workersError}</p>
              </div>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshWorkers()}
              >
                Retry
              </button>
            </div>
          )}

          {workersLoading && !workers && (
            <div className="empty-state" aria-busy="true">
              <p className="muted-note">
                Loading execution safety gates and worker heartbeats…
              </p>
            </div>
          )}

          {workers && (
            <>
              <div className={styles.gateGrid}>
                <div
                  className={`${styles.gateCard} ${
                    workers.execution_enabled
                      ? styles.gateCardWarn
                      : styles.gateCardOk
                  }`}
                >
                  <div className={styles.gateHead}>
                    <span className={styles.gateName}>execution_enabled</span>
                    <span
                      className={`${styles.badge} ${
                        workers.execution_enabled
                          ? styles.badgeWarn
                          : styles.badgeOk
                      }`}
                    >
                      {workers.execution_enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <p className={styles.gateDesc}>
                    {workers.execution_enabled
                      ? "Code execution job intake is currently enabled by server configuration."
                      : "Fail-closed default. The API rejects live code execution until explicitly authorized and hardened."}
                  </p>
                </div>

                <div
                  className={`${styles.gateCard} ${
                    workers.hardened_runtime_confirmed
                      ? styles.gateCardOk
                      : styles.gateCardWarn
                  }`}
                >
                  <div className={styles.gateHead}>
                    <span className={styles.gateName}>
                      hardened_runtime_confirmed
                    </span>
                    <span
                      className={`${styles.badge} ${
                        workers.hardened_runtime_confirmed
                          ? styles.badgeOk
                          : styles.badgeWarn
                      }`}
                    >
                      {workers.hardened_runtime_confirmed
                        ? "Confirmed"
                        : "Dev-Only (Unconfirmed)"}
                    </span>
                  </div>
                  <p className={styles.gateDesc}>
                    {workers.hardened_runtime_confirmed
                      ? "Operator has confirmed a hardened isolation runtime is deployed for sandbox workers."
                      : "Warning: Plain Docker (runc) defaults are for local development only and are insufficient for production arbitrary-code execution. Production requires hardened isolation (such as gVisor, Firecracker, or Kata Containers)."}
                  </p>
                </div>
              </div>

              <div className={styles.queueGrid}>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Queued Jobs</span>
                  <span className={styles.metricValue}>
                    {workers.queued_jobs}
                  </span>
                  <span className={styles.metricHint}>
                    Awaiting worker pickup
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Running Jobs</span>
                  <span className={styles.metricValue}>
                    {workers.running_jobs}
                  </span>
                  <span className={styles.metricHint}>
                    Currently executing in isolated workers
                  </span>
                </div>
              </div>

              {workers.workers.length === 0 ? (
                <div className="empty-state">
                  <p className="muted-note">
                    No worker heartbeats recorded yet. Execution workers report
                    here once deployed and polling.
                  </p>
                </div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Worker ID</th>
                        <th scope="col">Runtime Kind</th>
                        <th scope="col">Last Seen</th>
                        <th scope="col">Heartbeat Health</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workers.workers.map((worker) => (
                        <tr key={worker.worker_id}>
                          <td className={styles.monoCell}>
                            {worker.worker_id}
                          </td>
                          <td className={styles.monoCell}>
                            {worker.runtime_kind}
                          </td>
                          <td className={styles.monoCell}>
                            {formatDateTime(worker.last_seen_at)}
                          </td>
                          <td>
                            <span
                              className={`${styles.badge} ${
                                worker.is_fresh
                                  ? styles.badgeOk
                                  : styles.badgeErr
                              }`}
                            >
                              {worker.is_fresh ? "Fresh" : "Stale"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 5: User Management */}
      {activeTab === "users" && (
        <div
          id="admin-panel-users"
          role="tabpanel"
          aria-labelledby="admin-tab-users"
          className={styles.panel}
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 className="section-title">User Management</h2>
              <p className={styles.panelSubtitle}>
                Manage account activation status. Self-deactivation is blocked
                both in the UI and by server HTTP 409 validation.
              </p>
            </div>
            <button
              type="button"
              className={`action-button ${styles.smallButton}`}
              onClick={() => void refreshUsers(usersOffset)}
              disabled={usersRefreshing}
            >
              {usersRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {usersFeedback && (
            <div
              className={`${styles.feedback} ${
                usersFeedback.kind === "ok"
                  ? styles.feedbackOk
                  : styles.feedbackErr
              }`}
              role="status"
            >
              {usersFeedback.text}
            </div>
          )}

          {usersError && (
            <div
              className={`${styles.banner} ${styles.bannerErr}`}
              role="alert"
            >
              <div className={styles.bannerBody}>
                <p className={styles.bannerTitle}>Failed to load users</p>
                <p className={styles.bannerText}>{usersError}</p>
              </div>
              <button
                type="button"
                className={`action-button ${styles.smallButton}`}
                onClick={() => void refreshUsers(usersOffset)}
              >
                Retry
              </button>
            </div>
          )}

          {usersLoading && !usersData && (
            <div className="empty-state" aria-busy="true">
              <p className="muted-note">Loading user accounts…</p>
            </div>
          )}

          {usersData && usersData.items.length === 0 && (
            <div className="empty-state">
              <p className="muted-note">No user accounts found.</p>
            </div>
          )}

          {usersData && usersData.items.length > 0 && (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Display Name</th>
                      <th scope="col">Email</th>
                      <th scope="col">Role</th>
                      <th scope="col">Status</th>
                      <th scope="col">Created</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersData.items.map((account) => {
                      const isSelf = account.id === user.id;
                      const isUpdating = updatingUserId === account.id;
                      return (
                        <tr key={account.id}>
                          <td className={styles.primaryCell}>
                            {account.display_name}
                          </td>
                          <td className={styles.monoCell}>{account.email}</td>
                          <td>
                            <span
                              className={`${styles.badge} ${
                                account.role === "admin"
                                  ? styles.badgeWarn
                                  : styles.badgeNeutral
                              }`}
                            >
                              {account.role}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`${styles.badge} ${
                                account.is_active
                                  ? styles.badgeOk
                                  : styles.badgeErr
                              }`}
                            >
                              {account.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className={styles.monoCell}>
                            {formatDateTime(account.created_at)}
                          </td>
                          <td>
                            {isSelf ? (
                              <button
                                type="button"
                                className={`action-button ${styles.smallButton} ${styles.selfTag}`}
                                disabled
                                aria-label="Current admin account cannot be deactivated"
                              >
                                Current admin
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`action-button ${styles.smallButton}`}
                                disabled={isUpdating}
                                onClick={() =>
                                  void handleUserStatusToggle(account)
                                }
                              >
                                {isUpdating
                                  ? "Updating…"
                                  : account.is_active
                                    ? "Deactivate"
                                    : "Activate"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className={styles.paginationBar}>
                <span>
                  Showing {usersStart}–{usersEnd} of {usersData.total} accounts
                </span>
                <div className={styles.paginationActions}>
                  <button
                    type="button"
                    className={`action-button ${styles.smallButton}`}
                    disabled={usersOffset === 0 || usersRefreshing}
                    onClick={() =>
                      setUsersOffset((o) => Math.max(0, o - USERS_PAGE_SIZE))
                    }
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={`action-button ${styles.smallButton}`}
                    disabled={
                      usersOffset + USERS_PAGE_SIZE >= usersData.total ||
                      usersRefreshing
                    }
                    onClick={() => setUsersOffset((o) => o + USERS_PAGE_SIZE)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
