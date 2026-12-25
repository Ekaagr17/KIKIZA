"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type {
  AchievementsListResponse,
  AttemptHistoryResponse,
  ChallengesListResponse,
  GamificationProfileResponse,
  LeaderboardResponse,
  StudentProgressSummaryResponse,
} from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, fetchMyAttempts, fetchProgressSummary } from "@/lib/api";
import {
  fetchAchievements,
  fetchChallenges,
  fetchGamificationMe,
  fetchLeaderboard,
  updateGamificationPreferences,
} from "@/lib/cycle2-api";
import styles from "./StudentDashboard.module.css";

interface DashboardState {
  profile: GamificationProfileResponse | null;
  achievements: AchievementsListResponse | null;
  challenges: ChallengesListResponse | null;
  leaderboard: LeaderboardResponse | null;
  progress: StudentProgressSummaryResponse | null;
  attempts: AttemptHistoryResponse | null;
}

interface DashboardErrors {
  profile: string | null;
  achievements: string | null;
  challenges: string | null;
  leaderboard: string | null;
  progress: string | null;
  attempts: string | null;
}

const EMPTY_DATA: DashboardState = {
  profile: null,
  achievements: null,
  challenges: null,
  leaderboard: null,
  progress: null,
  attempts: null,
};

const EMPTY_ERRORS: DashboardErrors = {
  profile: null,
  achievements: null,
  challenges: null,
  leaderboard: null,
  progress: null,
  attempts: null,
};

function clampPercent(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)));
}

function formatDateOnly(isoDate: string | null): string {
  if (!isoDate) return "No activity yet";
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return parsed.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof ApiError ? reason.message : fallback;
}

function isUnauthorized(reason: unknown): boolean {
  return reason instanceof ApiError && reason.status === 401;
}

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.25 8.5L6.5 11.75L12.75 4.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3.25"
        y="7.25"
        width="9.5"
        height="6.5"
        rx="1.25"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.25 7.25V5.25a2.75 2.75 0 015.5 0v2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StudentDashboard() {
  const { user, csrfToken, isLoading: authLoading, clearSession } = useAuth();
  const userId = user?.id ?? null;

  const [data, setData] = useState<DashboardState>(EMPTY_DATA);
  const [errors, setErrors] = useState<DashboardErrors>(EMPTY_ERRORS);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [isUpdatingPref, setIsUpdatingPref] = useState<boolean>(false);
  const [prefFeedback, setPrefFeedback] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    const { signal } = controller;

    Promise.allSettled([
      fetchGamificationMe(signal),
      fetchAchievements(signal),
      fetchChallenges(signal),
      fetchLeaderboard(20, signal),
      fetchProgressSummary({ signal }),
      fetchMyAttempts({ limit: 10, offset: 0, signal }),
    ]).then((results) => {
      if (signal.aborted) return;

      const anyUnauthorized = results.some(
        (res) => res.status === "rejected" && isUnauthorized(res.reason),
      );
      if (anyUnauthorized) {
        setData(EMPTY_DATA);
        setErrors(EMPTY_ERRORS);
        setLoadedUserId(null);
        clearSession();
        return;
      }

      const [
        profileRes,
        achievementsRes,
        challengesRes,
        leaderboardRes,
        progressRes,
        attemptsRes,
      ] = results;

      setData({
        profile: profileRes.status === "fulfilled" ? profileRes.value : null,
        achievements:
          achievementsRes.status === "fulfilled" ? achievementsRes.value : null,
        challenges:
          challengesRes.status === "fulfilled" ? challengesRes.value : null,
        leaderboard:
          leaderboardRes.status === "fulfilled" ? leaderboardRes.value : null,
        progress: progressRes.status === "fulfilled" ? progressRes.value : null,
        attempts: attemptsRes.status === "fulfilled" ? attemptsRes.value : null,
      });

      setErrors({
        profile:
          profileRes.status === "rejected"
            ? errorMessage(
                profileRes.reason,
                "Could not load XP and streak details.",
              )
            : null,
        achievements:
          achievementsRes.status === "rejected"
            ? errorMessage(
                achievementsRes.reason,
                "Could not load achievements.",
              )
            : null,
        challenges:
          challengesRes.status === "rejected"
            ? errorMessage(challengesRes.reason, "Could not load challenges.")
            : null,
        leaderboard:
          leaderboardRes.status === "rejected"
            ? errorMessage(leaderboardRes.reason, "Could not load leaderboard.")
            : null,
        progress:
          progressRes.status === "rejected"
            ? errorMessage(
                progressRes.reason,
                "Could not load topic progress summary.",
              )
            : null,
        attempts:
          attemptsRes.status === "rejected"
            ? errorMessage(
                attemptsRes.reason,
                "Could not load recent practice attempts.",
              )
            : null,
      });

      setLoadedUserId(userId);
    });

    return () => controller.abort();
  }, [userId, refreshTick, clearSession]);

  const handleRetry = useCallback(() => {
    setLoadedUserId(null);
    setPrefFeedback(null);
    setPrefError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  const handleToggleLeaderboard = useCallback(async () => {
    const profile = data.profile;
    if (!profile || isUpdatingPref) return;

    setPrefFeedback(null);
    setPrefError(null);

    if (!csrfToken) {
      setPrefError("Session token unavailable. Please sign in again.");
      return;
    }

    const nextValue = !profile.leaderboard_opt_in;
    setIsUpdatingPref(true);

    try {
      const updatedProfile = await updateGamificationPreferences(
        nextValue,
        csrfToken,
      );
      setData((prev) => ({ ...prev, profile: updatedProfile }));
      setPrefFeedback(
        nextValue
          ? "Opted in. Your display name, level, XP, and streak are now visible."
          : "Opted out. Your profile is hidden from the public leaderboard.",
      );

      try {
        const refreshedLeaderboard = await fetchLeaderboard(20);
        setData((prev) => ({ ...prev, leaderboard: refreshedLeaderboard }));
        setErrors((prev) => ({ ...prev, leaderboard: null }));
      } catch (err) {
        if (isUnauthorized(err)) {
          setData(EMPTY_DATA);
          setErrors(EMPTY_ERRORS);
          setLoadedUserId(null);
          clearSession();
          return;
        }
        setErrors((prev) => ({
          ...prev,
          leaderboard: errorMessage(err, "Could not refresh leaderboard."),
        }));
      }
    } catch (err) {
      if (isUnauthorized(err)) {
        setData(EMPTY_DATA);
        setErrors(EMPTY_ERRORS);
        setLoadedUserId(null);
        clearSession();
        return;
      }
      setPrefError(
        errorMessage(err, "Could not update leaderboard visibility."),
      );
    } finally {
      setIsUpdatingPref(false);
    }
  }, [data.profile, isUpdatingPref, csrfToken, clearSession]);

  // 1. Auth Loading or Initial Dashboard Loading
  if (authLoading) {
    return (
      <div className={styles.dashboard} aria-busy="true">
        <section className="page-intro">
          <p className="eyebrow">Student Dashboard</p>
          <h1 className="page-title">Loading your account…</h1>
          <p className="hero-copy">
            Checking your session before loading live XP, challenges, and saved
            progress.
          </p>
        </section>
        <div
          className={`${styles.skeletonBlock} ${styles.skeletonHero} ${styles.pulse}`}
        />
      </div>
    );
  }

  // 2. Signed-Out State (Zero fake XP or demo metrics)
  if (!user) {
    return (
      <div className={styles.dashboard}>
        <section className="page-intro">
          <p className="eyebrow">Student Dashboard · Account Required</p>
          <h1 className="page-title">Track real progress, XP, and streaks</h1>
          <p className="hero-copy">
            Sign in to view your live level, daily XP cap, active challenges,
            achievements, topic completions, and practice history persisted to
            your account.
          </p>
        </section>

        <section
          className={styles.statePanel}
          aria-label="Authentication required"
        >
          <h2 className="section-title">You are currently signed out</h2>
          <p className="muted-note">
            No demo XP, mock streaks, or placeholder leaderboard entries are
            shown while signed out. Create a student account or sign in to load
            your actual learning record.
          </p>
          <div className={styles.stateActions}>
            <Link
              href="/login?next=/dashboard"
              className="action-button action-primary"
            >
              Sign in
            </Link>
            <Link href="/register" className="action-button">
              Create account
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const isDataLoading = loadedUserId !== user.id;

  if (isDataLoading) {
    return (
      <div className={styles.dashboard} aria-busy="true">
        <section className="page-intro">
          <div className={styles.introRow}>
            <div className={styles.introMain}>
              <p className="eyebrow">Student Dashboard · Account Record</p>
              <h1 className="page-title">
                {user.display_name}&rsquo;s dashboard
              </h1>
              <p className="hero-copy">
                Loading XP, streaks, challenges, achievements, and practice
                history…
              </p>
            </div>
          </div>
        </section>
        <div
          className={`${styles.skeletonBlock} ${styles.skeletonHero} ${styles.pulse}`}
        />
        <div className={styles.mainGrid}>
          <div className={styles.primaryColumn}>
            <div
              className={`${styles.skeletonBlock} ${styles.skeletonCard} ${styles.pulse}`}
            />
            <div
              className={`${styles.skeletonBlock} ${styles.skeletonCard} ${styles.pulse}`}
            />
          </div>
          <div className={styles.sideColumn}>
            <div
              className={`${styles.skeletonBlock} ${styles.skeletonPanel} ${styles.pulse}`}
            />
          </div>
        </div>
      </div>
    );
  }

  const allFailed =
    !data.profile &&
    !data.achievements &&
    !data.challenges &&
    !data.leaderboard &&
    !data.progress &&
    !data.attempts;

  if (allFailed) {
    return (
      <div className={styles.dashboard}>
        <section className="page-intro">
          <p className="eyebrow">Student Dashboard · Account Record</p>
          <h1 className="page-title">{user.display_name}&rsquo;s dashboard</h1>
        </section>
        <section className={styles.statePanel} role="alert">
          <h2 className="section-title">Unable to load dashboard data</h2>
          <p className="muted-note">
            {errors.profile ??
              errors.progress ??
              "The backend API did not return your dashboard data. Please try again."}
          </p>
          <div className={styles.stateActions}>
            <button
              type="button"
              className="action-button action-primary"
              onClick={handleRetry}
            >
              Retry
            </button>
            <Link href="/learn" className="action-button">
              Browse Semesters
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const anyError = Object.values(errors).some(Boolean);
  const { profile, achievements, challenges, leaderboard, progress, attempts } =
    data;

  const levelPercent = profile
    ? clampPercent(profile.xp_into_level, profile.xp_for_next_level)
    : 0;
  const dailyCapPercent = profile
    ? clampPercent(profile.today_xp_earned, profile.daily_xp_cap)
    : 0;
  const dailyCapReached = profile
    ? profile.today_xp_earned >= profile.daily_xp_cap
    : false;

  const accuracy =
    progress && progress.total_attempts > 0
      ? Math.round((progress.correct_attempts / progress.total_attempts) * 100)
      : null;

  return (
    <div className={styles.dashboard}>
      <section className="page-intro">
        <div className={styles.introRow}>
          <div className={styles.introMain}>
            <p className="eyebrow">Student Dashboard · Account Record</p>
            <h1 className="page-title">
              {user.display_name}&rsquo;s dashboard
            </h1>
            <p className="hero-copy">
              Live XP, daily caps, streaks, challenges, achievements, and
              curriculum progress persisted to PostgreSQL under your account.
            </p>
          </div>
          <nav className={styles.quickLinks} aria-label="Dashboard shortcuts">
            <Link href="/learn" className="action-button">
              Semesters
            </Link>
            <Link href="/practice" className="action-button">
              Practice
            </Link>
            <Link href="/revision" className="action-button">
              Revision
            </Link>
            <Link href="/assessments" className="action-button">
              Assessments
            </Link>
          </nav>
        </div>
      </section>

      {anyError && (
        <div className={styles.partialBanner} role="alert">
          <span>
            Some dashboard sections could not be loaded. Available account data
            is shown below.
          </span>
          <button type="button" className="action-button" onClick={handleRetry}>
            Retry all
          </button>
        </div>
      )}

      {/* 1. Level, XP, Daily Cap, Streak & Accuracy Hero Band */}
      <section
        className={styles.heroPanel}
        aria-label="Level, XP, and progress summary"
      >
        {profile ? (
          <>
            <div className={styles.xpTopRow}>
              <div className={styles.levelBlock}>
                <div className={styles.levelHeader}>
                  <div className={styles.levelTitleGroup}>
                    <span className={styles.levelBadge}>
                      Level {profile.level}
                    </span>
                    <div className={styles.totalXpValue}>
                      {profile.total_xp.toLocaleString()}
                      <span className={styles.xpUnit}>XP</span>
                    </div>
                  </div>
                  <span className={styles.xpFraction}>
                    {profile.xp_into_level.toLocaleString()} /{" "}
                    {profile.xp_for_next_level.toLocaleString()} XP
                  </span>
                </div>

                <div
                  className={styles.progressTrack}
                  role="progressbar"
                  aria-label="Progress to next level"
                  aria-valuenow={profile.xp_into_level}
                  aria-valuemin={0}
                  aria-valuemax={profile.xp_for_next_level}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${levelPercent}%` }}
                  />
                </div>

                <div className={styles.xpMetaLine}>
                  <span>
                    {levelPercent}% toward Level {profile.level + 1}
                  </span>
                  <span className="mono">
                    {Math.max(
                      0,
                      profile.xp_for_next_level - profile.xp_into_level,
                    ).toLocaleString()}{" "}
                    XP remaining
                  </span>
                </div>
              </div>

              <div className={styles.dailyCapBlock}>
                <div className={styles.dailyCapHeader}>
                  <span className={styles.metricLabel}>Daily XP Cap (UTC)</span>
                  <span className={styles.dailyCapValue}>
                    {profile.today_xp_earned.toLocaleString()} /{" "}
                    {profile.daily_xp_cap.toLocaleString()} XP
                  </span>
                </div>
                <div
                  className={`${styles.progressTrack} ${styles.progressTrackThin}`}
                  role="progressbar"
                  aria-label="Daily XP earned toward daily cap"
                  aria-valuenow={profile.today_xp_earned}
                  aria-valuemin={0}
                  aria-valuemax={profile.daily_xp_cap}
                >
                  <div
                    className={`${styles.progressFill} ${dailyCapReached ? styles.progressFillWarn : ""}`}
                    style={{ width: `${dailyCapPercent}%` }}
                  />
                </div>
                <span
                  className={
                    dailyCapReached ? styles.capReachedText : styles.kpiSub
                  }
                >
                  {dailyCapReached
                    ? "Daily XP cap reached — resets next UTC day."
                    : `${Math.max(0, profile.daily_xp_cap - profile.today_xp_earned).toLocaleString()} XP available today`}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className={styles.sectionError} role="alert">
            <span>{errors.profile ?? "Could not load XP profile."}</span>
            <button
              type="button"
              className="action-button"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        )}

        <div className={styles.kpiStrip}>
          <div className={styles.kpiCell}>
            <span className={styles.metricLabel}>Current Streak</span>
            <span className={styles.kpiValue}>
              {profile
                ? `${profile.current_streak} ${profile.current_streak === 1 ? "day" : "days"}`
                : "—"}
            </span>
            <span className={styles.kpiSub}>
              {profile
                ? `Last active: ${formatDateOnly(profile.last_activity_date ?? null)}`
                : "Unavailable"}
            </span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.metricLabel}>Best Streak</span>
            <span className={styles.kpiValue}>
              {profile
                ? `${profile.longest_streak} ${profile.longest_streak === 1 ? "day" : "days"}`
                : "—"}
            </span>
            <span className={styles.kpiSub}>All-time consecutive days</span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.metricLabel}>Completed Topics</span>
            <span className={styles.kpiValue}>
              {progress
                ? `${progress.completed_topics} / ${progress.total_approved_topics}`
                : "—"}
            </span>
            <span className={styles.kpiSub}>
              {progress
                ? `${progress.in_progress_topics} in progress`
                : (errors.progress ?? "Unavailable")}
            </span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.metricLabel}>Practice Accuracy</span>
            <span className={styles.kpiValue}>
              {progress ? (accuracy === null ? "—" : `${accuracy}%`) : "—"}
            </span>
            <span className={styles.kpiSub}>
              {progress
                ? progress.total_attempts > 0
                  ? `${progress.correct_attempts} / ${progress.total_attempts} correct`
                  : "No attempts yet"
                : "Unavailable"}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Challenges, Achievements & Privacy-Safe Leaderboard */}
      <div className={styles.mainGrid}>
        <div className={styles.primaryColumn}>
          {/* Active Challenges */}
          <section
            className={styles.section}
            aria-labelledby="challenges-heading"
          >
            <div className={styles.sectionHeader}>
              <h2 id="challenges-heading" className="section-title">
                Active Challenges
              </h2>
              {challenges && (
                <span className={styles.sectionCount}>
                  {challenges.completed_count} / {challenges.total_count}{" "}
                  completed
                </span>
              )}
            </div>

            {errors.challenges ? (
              <div className={styles.sectionError} role="alert">
                <span>{errors.challenges}</span>
                <button
                  type="button"
                  className="action-button"
                  onClick={handleRetry}
                >
                  Retry
                </button>
              </div>
            ) : !challenges || challenges.items.length === 0 ? (
              <div className="empty-state">
                <p className="muted-note">
                  No active daily or weekly challenges are configured right now.
                </p>
              </div>
            ) : (
              <ul className={styles.challengeList}>
                {challenges.items.map((challenge) => {
                  const pct = clampPercent(
                    challenge.progress_count,
                    challenge.target_count,
                  );
                  return (
                    <li
                      key={`${challenge.code}-${challenge.period_key}`}
                      className={`${styles.challengeItem} ${challenge.completed ? styles.challengeDone : ""}`}
                    >
                      <div className={styles.challengeTop}>
                        <div className={styles.challengeTitleGroup}>
                          <h3 className={styles.challengeTitle}>
                            {challenge.title}
                          </h3>
                          <p className={styles.challengeDesc}>
                            {challenge.description}
                          </p>
                        </div>
                        <div className={styles.challengeBadges}>
                          <span className={styles.kindTag}>
                            {challenge.challenge_kind}
                          </span>
                          <span className={styles.xpTag}>
                            +{challenge.xp_reward} XP
                          </span>
                          {challenge.completed && (
                            <span className={styles.doneTag}>Completed</span>
                          )}
                        </div>
                      </div>

                      <div
                        className={`${styles.progressTrack} ${styles.progressTrackThin}`}
                        role="progressbar"
                        aria-label={`${challenge.title} progress`}
                        aria-valuenow={Math.min(
                          challenge.progress_count,
                          challenge.target_count,
                        )}
                        aria-valuemin={0}
                        aria-valuemax={challenge.target_count}
                      >
                        <div
                          className={`${styles.progressFill} ${challenge.completed ? "" : styles.progressFillMuted}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className={styles.challengeFooter}>
                        <span>
                          {challenge.progress_count} / {challenge.target_count}{" "}
                          ({pct}%)
                        </span>
                        <span>
                          {challenge.completed && challenge.completed_at
                            ? `Done ${formatDateTime(challenge.completed_at)}`
                            : `Period ${challenge.period_key}`}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Achievements Collection */}
          <section
            className={styles.section}
            aria-labelledby="achievements-heading"
          >
            <div className={styles.sectionHeader}>
              <h2 id="achievements-heading" className="section-title">
                Achievements
              </h2>
              {achievements && (
                <span className={styles.sectionCount}>
                  {achievements.unlocked_count} / {achievements.total_count}{" "}
                  unlocked
                </span>
              )}
            </div>

            {errors.achievements ? (
              <div className={styles.sectionError} role="alert">
                <span>{errors.achievements}</span>
                <button
                  type="button"
                  className="action-button"
                  onClick={handleRetry}
                >
                  Retry
                </button>
              </div>
            ) : !achievements || achievements.items.length === 0 ? (
              <div className="empty-state">
                <p className="muted-note">
                  No achievements are active in this catalog yet.
                </p>
              </div>
            ) : (
              <ul className={styles.achievementGrid}>
                {achievements.items.map((item) => (
                  <li
                    key={item.code}
                    className={`${styles.achievementCard} ${item.unlocked ? styles.achievementUnlocked : styles.achievementLocked}`}
                  >
                    <div className={styles.achievementHead}>
                      <span
                        className={styles.achievementIcon}
                        aria-label={item.unlocked ? "Unlocked" : "Locked"}
                      >
                        {item.unlocked ? <CheckIcon /> : <LockIcon />}
                      </span>
                      <div>
                        <h3 className={styles.achievementTitle}>
                          {item.title}
                        </h3>
                        <p className={styles.achievementDesc}>
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className={styles.achievementMeta}>
                      <span className={styles.achievementReward}>
                        +{item.xp_reward} XP
                      </span>
                      <span>
                        {item.unlocked && item.unlocked_at
                          ? `Unlocked ${formatDateTime(item.unlocked_at)}`
                          : `Target: ${item.threshold}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Opt-in Privacy-Safe Leaderboard */}
        <aside
          className={styles.sideColumn}
          aria-labelledby="leaderboard-heading"
        >
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 id="leaderboard-heading" className="section-title">
                Leaderboard
              </h2>
              {leaderboard && (
                <span className={styles.sectionCount}>
                  Top {leaderboard.limit} · Opt-in
                </span>
              )}
            </div>

            <div className={styles.leaderboardPanel}>
              <div className={styles.privacyBox}>
                <p className={styles.privacyText}>
                  Privacy-safe &amp; opt-in only. The leaderboard displays only{" "}
                  <strong>display name</strong>, <strong>level</strong>,{" "}
                  <strong>XP</strong>, and <strong>current streak</strong> —
                  never your email address or user ID.
                </p>

                {profile ? (
                  <div className={styles.toggleRow}>
                    <span
                      className={styles.toggleLabel}
                      id="leaderboard-optin-label"
                    >
                      {profile.leaderboard_opt_in
                        ? "Listed on leaderboard"
                        : "Hidden from leaderboard"}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={profile.leaderboard_opt_in}
                      aria-labelledby="leaderboard-optin-label"
                      aria-busy={isUpdatingPref}
                      disabled={isUpdatingPref}
                      className={`${styles.switchButton} ${profile.leaderboard_opt_in ? styles.switchButtonOn : ""}`}
                      onClick={handleToggleLeaderboard}
                    >
                      <span className={styles.switchDot} aria-hidden="true" />
                      {isUpdatingPref
                        ? "Saving…"
                        : profile.leaderboard_opt_in
                          ? "Opted in"
                          : "Opt in"}
                    </button>
                  </div>
                ) : (
                  <p className={styles.kpiSub}>
                    Opt-in preference is unavailable while your profile failed
                    to load.
                  </p>
                )}

                {prefFeedback && (
                  <p className={styles.toggleFeedback} role="status">
                    {prefFeedback}
                  </p>
                )}
                {prefError && (
                  <p className={styles.toggleError} role="alert">
                    {prefError}
                  </p>
                )}
              </div>

              {errors.leaderboard ? (
                <div className={styles.sectionError} role="alert">
                  <span>{errors.leaderboard}</span>
                  <button
                    type="button"
                    className="action-button"
                    onClick={handleRetry}
                  >
                    Retry
                  </button>
                </div>
              ) : !leaderboard || leaderboard.entries.length === 0 ? (
                <div className="empty-state">
                  <p className="muted-note">
                    No students have opted in to the leaderboard yet. Toggle
                    opt-in above to appear first.
                  </p>
                </div>
              ) : (
                <div className={styles.tableScroll}>
                  <table className={styles.leaderboardTable}>
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Student</th>
                        <th scope="col" className={styles.numCell}>
                          Lvl
                        </th>
                        <th scope="col" className={styles.numCell}>
                          XP
                        </th>
                        <th scope="col" className={styles.numCell}>
                          Streak
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.entries.map((entry) => (
                        <tr key={`${entry.rank}-${entry.display_name}`}>
                          <td
                            className={`${styles.rankCell} ${entry.rank <= 3 ? styles.rankTop : ""}`}
                          >
                            {entry.rank}
                          </td>
                          <td>{entry.display_name}</td>
                          <td className={styles.numCell}>{entry.level}</td>
                          <td className={styles.numCell}>
                            {entry.total_xp.toLocaleString()}
                          </td>
                          <td className={styles.numCell}>
                            {entry.current_streak}d
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* 3. Tracked Topics Progress */}
      <section
        className={styles.section}
        aria-labelledby="tracked-topics-heading"
      >
        <div className={styles.sectionHeader}>
          <h2 id="tracked-topics-heading" className="section-title">
            Tracked Topics
          </h2>
          <Link href="/learn" className="action-button">
            Browse Semesters
          </Link>
        </div>

        {errors.progress ? (
          <div className={styles.sectionError} role="alert">
            <span>{errors.progress}</span>
            <button
              type="button"
              className="action-button"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        ) : !progress || progress.items.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              No saved topic progress yet. Open{" "}
              <Link href="/learn" className="inline-link">
                Semesters
              </Link>{" "}
              to start tracking completions and practice attempts.
            </p>
          </div>
        ) : (
          <ul className={styles.topicList}>
            {progress.items.map((item) => (
              <li key={item.topic_id} className={styles.topicRow}>
                <div>
                  <p className={styles.topicEyebrow}>
                    Semester {item.semester_number} · {item.subject_title}
                  </p>
                  <Link
                    href={`/learn/topics/${item.topic_slug}`}
                    className="topic-link"
                  >
                    {item.topic_title}
                  </Link>
                </div>
                <span className={`status-tag status-tag-${item.status}`}>
                  {item.status.replace("_", " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Recent Practice Attempts */}
      <section
        className={styles.section}
        aria-labelledby="recent-attempts-heading"
      >
        <div className={styles.sectionHeader}>
          <h2 id="recent-attempts-heading" className="section-title">
            Recent Practice Attempts
          </h2>
          <Link href="/practice" className="action-button">
            Open Practice
          </Link>
        </div>

        {errors.attempts ? (
          <div className={styles.sectionError} role="alert">
            <span>{errors.attempts}</span>
            <button
              type="button"
              className="action-button"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        ) : !attempts || attempts.items.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              No graded practice attempts recorded yet. Visit{" "}
              <Link href="/practice" className="inline-link">
                Practice
              </Link>{" "}
              or any topic&rsquo;s Practice tab to get started.
            </p>
          </div>
        ) : (
          <div className={styles.tableScroll}>
            <table className="comparison-table">
              <thead>
                <tr>
                  <th scope="col">Topic</th>
                  <th scope="col">Question</th>
                  <th scope="col">Result</th>
                  <th scope="col">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {attempts.items.map((attempt) => (
                  <tr key={attempt.attempt_id}>
                    <td>
                      <Link
                        href={`/learn/topics/${attempt.topic_slug}`}
                        className="inline-link"
                      >
                        {attempt.topic_title}
                      </Link>
                    </td>
                    <td>{attempt.question_prompt}</td>
                    <td
                      className={`mono ${attempt.is_correct ? styles.resultCorrect : styles.resultIncorrect}`}
                    >
                      {attempt.is_correct ? "correct" : "incorrect"}
                    </td>
                    <td className="mono">
                      {formatDateTime(attempt.submitted_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
