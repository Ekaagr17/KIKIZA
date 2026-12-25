"""Gamification, assessments, and spaced-revision (SM-2) tables + append-only triggers.

Revision ID: 0005_gamif_assess_rev
Revises: 0004_praxis_live
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_gamif_assess_rev"
down_revision: str | None = "0004_praxis_live"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # --- Gamification tables ---
    op.create_table(
        "xp_events",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("source_type", sa.Text(), nullable=False),
        sa.Column("source_ref_id", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), nullable=False),
        sa.Column("xp_delta", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_xp_events_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_xp_events")),
        sa.UniqueConstraint("idempotency_key", name=op.f("uq_xp_events_idempotency_key")),
        sa.CheckConstraint(
            "source_type IN ('topic_complete', 'practice_correct', 'assessment_complete', "
            "'coding_pass', 'revision_review', 'challenge_complete')",
            name=op.f("ck_xp_events_source_type_valid"),
        ),
        sa.CheckConstraint(
            "char_length(btrim(source_ref_id)) BETWEEN 1 AND 256",
            name=op.f("ck_xp_events_source_ref_id_valid"),
        ),
        sa.CheckConstraint(
            "char_length(btrim(idempotency_key)) BETWEEN 1 AND 256",
            name=op.f("ck_xp_events_idempotency_key_valid"),
        ),
        sa.CheckConstraint("xp_delta BETWEEN 1 AND 500", name=op.f("ck_xp_events_xp_delta_range")),
    )
    op.create_index(
        "ix_xp_events_user_created", "xp_events", ["user_id", sa.text("created_at DESC")]
    )

    op.create_table(
        "user_gamification_state",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("total_xp", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("level", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("current_streak", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("longest_streak", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_activity_date", sa.Date(), nullable=True),
        sa.Column(
            "leaderboard_opt_in", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_user_gamification_state_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_user_gamification_state")),
        sa.CheckConstraint(
            "total_xp >= 0", name=op.f("ck_user_gamification_state_total_xp_nonneg")
        ),
        sa.CheckConstraint("level >= 1", name=op.f("ck_user_gamification_state_level_min")),
        sa.CheckConstraint(
            "current_streak >= 0", name=op.f("ck_user_gamification_state_current_streak_nonneg")
        ),
        sa.CheckConstraint(
            "longest_streak >= 0", name=op.f("ck_user_gamification_state_longest_streak_nonneg")
        ),
        sa.CheckConstraint(
            "longest_streak >= current_streak",
            name=op.f("ck_user_gamification_state_longest_ge_current"),
        ),
    )
    op.create_index(
        "ix_user_gamification_state_leaderboard",
        "user_gamification_state",
        [sa.text("total_xp DESC"), sa.text("current_streak DESC")],
        postgresql_where=sa.text("leaderboard_opt_in = true"),
    )

    op.create_table(
        "achievements",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("criteria_kind", sa.Text(), nullable=False),
        sa.Column("threshold", sa.Integer(), nullable=False),
        sa.Column("xp_reward", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_achievements")),
        sa.UniqueConstraint("code", name=op.f("uq_achievements_code")),
        sa.CheckConstraint(
            "char_length(btrim(code)) BETWEEN 1 AND 100", name=op.f("ck_achievements_code_valid")
        ),
        sa.CheckConstraint(
            "criteria_kind IN ('xp_total', 'streak_days', 'topics_completed', "
            "'practice_correct', 'challenges_completed')",
            name=op.f("ck_achievements_criteria_kind_valid"),
        ),
        sa.CheckConstraint("threshold > 0", name=op.f("ck_achievements_threshold_pos")),
        sa.CheckConstraint(
            "xp_reward BETWEEN 0 AND 500", name=op.f("ck_achievements_xp_reward_range")
        ),
    )

    op.create_table(
        "user_achievements",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("achievement_id", sa.Uuid(), nullable=False),
        sa.Column(
            "unlocked_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_user_achievements_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["achievement_id"],
            ["achievements.id"],
            name=op.f("fk_user_achievements_achievement_id_achievements"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_achievements")),
        sa.UniqueConstraint(
            "user_id", "achievement_id", name="uq_user_achievements_user_achievement"
        ),
    )
    op.create_index(
        op.f("ix_user_achievements_achievement_id"), "user_achievements", ["achievement_id"]
    )

    op.create_table(
        "challenges",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("challenge_kind", sa.Text(), nullable=False),
        sa.Column("metric_kind", sa.Text(), nullable=False),
        sa.Column("target_count", sa.Integer(), nullable=False),
        sa.Column("xp_reward", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_challenges")),
        sa.UniqueConstraint("code", name=op.f("uq_challenges_code")),
        sa.CheckConstraint(
            "char_length(btrim(code)) BETWEEN 1 AND 100", name=op.f("ck_challenges_code_valid")
        ),
        sa.CheckConstraint(
            "challenge_kind IN ('daily', 'weekly')",
            name=op.f("ck_challenges_challenge_kind_valid"),
        ),
        sa.CheckConstraint(
            "metric_kind IN ('practice_correct', 'topics_completed', "
            "'revision_reviews', 'coding_passes')",
            name=op.f("ck_challenges_metric_kind_valid"),
        ),
        sa.CheckConstraint("target_count > 0", name=op.f("ck_challenges_target_count_pos")),
        sa.CheckConstraint(
            "xp_reward BETWEEN 1 AND 500", name=op.f("ck_challenges_xp_reward_range")
        ),
    )

    op.create_table(
        "user_challenge_progress",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("challenge_id", sa.Uuid(), nullable=False),
        sa.Column("period_key", sa.Text(), nullable=False),
        sa.Column("progress_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_user_challenge_progress_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["challenge_id"],
            ["challenges.id"],
            name=op.f("fk_user_challenge_progress_challenge_id_challenges"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_challenge_progress")),
        sa.UniqueConstraint(
            "user_id",
            "challenge_id",
            "period_key",
            name="uq_user_challenge_progress_user_challenge_period",
        ),
        sa.CheckConstraint(
            "char_length(btrim(period_key)) BETWEEN 1 AND 32",
            name=op.f("ck_user_challenge_progress_period_key_valid"),
        ),
        sa.CheckConstraint(
            "progress_count >= 0", name=op.f("ck_user_challenge_progress_progress_nonneg")
        ),
    )
    op.create_index(
        op.f("ix_user_challenge_progress_challenge_id"),
        "user_challenge_progress",
        ["challenge_id"],
    )

    # --- Assessments tables ---
    op.create_table(
        "assessments",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=True),
        sa.Column("topic_id", sa.Uuid(), nullable=True),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("assessment_kind", sa.Text(), nullable=False),
        sa.Column("time_limit_minutes", sa.Integer(), nullable=False),
        sa.Column("passing_score_pct", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_assessments_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_assessments_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assessments")),
        sa.UniqueConstraint("slug", name=op.f("uq_assessments_slug")),
        sa.CheckConstraint(
            "assessment_kind IN ('topic_quiz', 'unit_test', 'mock_exam')",
            name=op.f("ck_assessments_assessment_kind_valid"),
        ),
        sa.CheckConstraint(
            "time_limit_minutes BETWEEN 5 AND 180",
            name=op.f("ck_assessments_time_limit_range"),
        ),
        sa.CheckConstraint(
            "passing_score_pct BETWEEN 0 AND 100",
            name=op.f("ck_assessments_passing_score_range"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published')", name=op.f("ck_assessments_status_valid")
        ),
    )
    op.create_index(op.f("ix_assessments_subject_id"), "assessments", ["subject_id"])
    op.create_index(op.f("ix_assessments_topic_id"), "assessments", ["topic_id"])
    op.create_index(
        "ix_assessments_published",
        "assessments",
        ["assessment_kind", "slug"],
        postgresql_where=sa.text("status = 'published'"),
    )

    op.create_table(
        "assessment_questions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("assessment_id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=False),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("points", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.ForeignKeyConstraint(
            ["assessment_id"],
            ["assessments.id"],
            name=op.f("fk_assessment_questions_assessment_id_assessments"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["practice_questions.id"],
            name=op.f("fk_assessment_questions_question_id_practice_questions"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assessment_questions")),
        sa.UniqueConstraint(
            "assessment_id", "question_id", name="uq_assessment_questions_assessment_question"
        ),
        sa.UniqueConstraint(
            "assessment_id", "sequence_order", name="uq_assessment_questions_assessment_order"
        ),
        sa.CheckConstraint(
            "sequence_order >= 0", name=op.f("ck_assessment_questions_sequence_order_nonneg")
        ),
        sa.CheckConstraint(
            "points BETWEEN 1 AND 20", name=op.f("ck_assessment_questions_points_range")
        ),
    )
    op.create_index(
        op.f("ix_assessment_questions_assessment_id"), "assessment_questions", ["assessment_id"]
    )
    op.create_index(
        op.f("ix_assessment_questions_question_id"), "assessment_questions", ["question_id"]
    )

    op.create_table(
        "assessment_sessions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("assessment_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'in_progress'"), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("earned_points", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("total_points", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("score_pct", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("passed", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_assessment_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"],
            ["assessments.id"],
            name=op.f("fk_assessment_sessions_assessment_id_assessments"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assessment_sessions")),
        sa.CheckConstraint(
            "status IN ('in_progress', 'submitted', 'expired')",
            name=op.f("ck_assessment_sessions_status_valid"),
        ),
        sa.CheckConstraint(
            "expires_at > started_at",
            name=op.f("ck_assessment_sessions_expires_after_started"),
        ),
        sa.CheckConstraint(
            "earned_points >= 0", name=op.f("ck_assessment_sessions_earned_points_nonneg")
        ),
        sa.CheckConstraint(
            "total_points >= 0", name=op.f("ck_assessment_sessions_total_points_nonneg")
        ),
        sa.CheckConstraint(
            "score_pct BETWEEN 0 AND 100", name=op.f("ck_assessment_sessions_score_pct_range")
        ),
        sa.CheckConstraint(
            "earned_points <= total_points", name=op.f("ck_assessment_sessions_earned_lte_total")
        ),
        sa.CheckConstraint(
            "(status = 'in_progress') = (submitted_at IS NULL)",
            name=op.f("ck_assessment_sessions_submitted_at_consistency"),
        ),
    )
    op.create_index(
        op.f("ix_assessment_sessions_assessment_id"), "assessment_sessions", ["assessment_id"]
    )
    op.create_index(
        "ix_assessment_sessions_user_started",
        "assessment_sessions",
        ["user_id", sa.text("started_at DESC")],
    )

    op.create_table(
        "assessment_responses",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=False),
        sa.Column("selected_option_index", sa.Integer(), nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("points_earned", sa.Integer(), nullable=False),
        sa.Column(
            "answered_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["assessment_sessions.id"],
            name=op.f("fk_assessment_responses_session_id_assessment_sessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["practice_questions.id"],
            name=op.f("fk_assessment_responses_question_id_practice_questions"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assessment_responses")),
        sa.UniqueConstraint(
            "session_id", "question_id", name="uq_assessment_responses_session_question"
        ),
        sa.CheckConstraint(
            "selected_option_index >= 0",
            name=op.f("ck_assessment_responses_selected_option_nonneg"),
        ),
        sa.CheckConstraint(
            "points_earned >= 0", name=op.f("ck_assessment_responses_points_earned_nonneg")
        ),
    )
    op.create_index(
        op.f("ix_assessment_responses_question_id"), "assessment_responses", ["question_id"]
    )

    # --- Revision (SM-2) tables ---
    op.create_table(
        "revision_cards",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=True),
        sa.Column("front_text", sa.Text(), nullable=False),
        sa.Column("back_text", sa.Text(), nullable=False),
        sa.Column(
            "difficulty", sa.Text(), server_default=sa.text("'foundational'"), nullable=False
        ),
        sa.Column("origin_kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_revision_cards_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"],
            ["users.id"],
            name=op.f("fk_revision_cards_owner_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_revision_cards")),
        sa.CheckConstraint(
            "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')",
            name=op.f("ck_revision_cards_difficulty_valid"),
        ),
        sa.CheckConstraint(
            "origin_kind IN ('authored', 'demo', 'student')",
            name=op.f("ck_revision_cards_origin_kind_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published')", name=op.f("ck_revision_cards_status_valid")
        ),
        sa.CheckConstraint(
            "char_length(btrim(front_text)) > 0", name=op.f("ck_revision_cards_front_text_nonempty")
        ),
        sa.CheckConstraint(
            "char_length(btrim(back_text)) > 0", name=op.f("ck_revision_cards_back_text_nonempty")
        ),
        sa.CheckConstraint(
            "origin_kind <> 'student' OR owner_user_id IS NOT NULL",
            name=op.f("ck_revision_cards_student_card_has_owner"),
        ),
    )
    op.create_index(op.f("ix_revision_cards_topic_id"), "revision_cards", ["topic_id"])
    op.create_index(op.f("ix_revision_cards_owner_user_id"), "revision_cards", ["owner_user_id"])
    op.create_index(
        "ix_revision_cards_shared_published",
        "revision_cards",
        ["topic_id"],
        postgresql_where=sa.text("owner_user_id IS NULL AND status = 'published'"),
    )
    op.create_index(
        "ix_revision_cards_owner_topic", "revision_cards", ["owner_user_id", "topic_id"]
    )

    op.create_table(
        "revision_card_states",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("card_id", sa.Uuid(), nullable=False),
        sa.Column("repetitions", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("interval_days", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("ease_factor", sa.Numeric(4, 2), server_default=sa.text("2.50"), nullable=False),
        sa.Column(
            "due_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_revision_card_states_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["card_id"],
            ["revision_cards.id"],
            name=op.f("fk_revision_card_states_card_id_revision_cards"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_revision_card_states")),
        sa.UniqueConstraint("user_id", "card_id", name="uq_revision_card_states_user_card"),
        sa.CheckConstraint("repetitions >= 0", name=op.f("ck_revision_card_states_rep_nonneg")),
        sa.CheckConstraint("interval_days >= 1", name=op.f("ck_revision_card_states_interval_min")),
        sa.CheckConstraint("ease_factor >= 1.30", name=op.f("ck_revision_card_states_ease_min")),
    )
    op.create_index(op.f("ix_revision_card_states_card_id"), "revision_card_states", ["card_id"])
    op.create_index(
        "ix_revision_card_states_user_due", "revision_card_states", ["user_id", "due_at"]
    )

    op.create_table(
        "revision_reviews",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("card_id", sa.Uuid(), nullable=False),
        sa.Column("quality", sa.Integer(), nullable=False),
        sa.Column("previous_interval_days", sa.Integer(), nullable=False),
        sa.Column("new_interval_days", sa.Integer(), nullable=False),
        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_revision_reviews_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["card_id"],
            ["revision_cards.id"],
            name=op.f("fk_revision_reviews_card_id_revision_cards"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_revision_reviews")),
        sa.CheckConstraint(
            "quality BETWEEN 0 AND 5", name=op.f("ck_revision_reviews_quality_range")
        ),
        sa.CheckConstraint(
            "previous_interval_days >= 0", name=op.f("ck_revision_reviews_prev_interval_nonneg")
        ),
        sa.CheckConstraint(
            "new_interval_days >= 1", name=op.f("ck_revision_reviews_new_interval_min")
        ),
    )
    op.create_index(op.f("ix_revision_reviews_card_id"), "revision_reviews", ["card_id"])
    op.create_index(
        "ix_revision_reviews_user_reviewed",
        "revision_reviews",
        ["user_id", sa.text("reviewed_at DESC")],
    )

    # Append-only immutability triggers matching question_attempts and code_submissions.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_xp_event_update()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'xp_events rows are append-only and cannot be updated';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_xp_events_no_update
        BEFORE UPDATE ON xp_events
        FOR EACH ROW EXECUTE FUNCTION prevent_xp_event_update();
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_revision_review_update()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'revision_reviews rows are append-only and cannot be updated';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_revision_reviews_no_update
        BEFORE UPDATE ON revision_reviews
        FOR EACH ROW EXECUTE FUNCTION prevent_revision_review_update();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_revision_reviews_no_update ON revision_reviews;")
    op.execute("DROP FUNCTION IF EXISTS prevent_revision_review_update();")
    op.execute("DROP TRIGGER IF EXISTS trg_xp_events_no_update ON xp_events;")
    op.execute("DROP FUNCTION IF EXISTS prevent_xp_event_update();")

    op.drop_index("ix_revision_reviews_user_reviewed", table_name="revision_reviews")
    op.drop_index(op.f("ix_revision_reviews_card_id"), table_name="revision_reviews")
    op.drop_table("revision_reviews")

    op.drop_index("ix_revision_card_states_user_due", table_name="revision_card_states")
    op.drop_index(op.f("ix_revision_card_states_card_id"), table_name="revision_card_states")
    op.drop_table("revision_card_states")

    op.drop_index("ix_revision_cards_owner_topic", table_name="revision_cards")
    op.drop_index("ix_revision_cards_shared_published", table_name="revision_cards")
    op.drop_index(op.f("ix_revision_cards_owner_user_id"), table_name="revision_cards")
    op.drop_index(op.f("ix_revision_cards_topic_id"), table_name="revision_cards")
    op.drop_table("revision_cards")

    op.drop_index(op.f("ix_assessment_responses_question_id"), table_name="assessment_responses")
    op.drop_table("assessment_responses")

    op.drop_index("ix_assessment_sessions_user_started", table_name="assessment_sessions")
    op.drop_index(op.f("ix_assessment_sessions_assessment_id"), table_name="assessment_sessions")
    op.drop_table("assessment_sessions")

    op.drop_index(op.f("ix_assessment_questions_question_id"), table_name="assessment_questions")
    op.drop_index(op.f("ix_assessment_questions_assessment_id"), table_name="assessment_questions")
    op.drop_table("assessment_questions")

    op.drop_index("ix_assessments_published", table_name="assessments")
    op.drop_index(op.f("ix_assessments_topic_id"), table_name="assessments")
    op.drop_index(op.f("ix_assessments_subject_id"), table_name="assessments")
    op.drop_table("assessments")

    op.drop_index(
        op.f("ix_user_challenge_progress_challenge_id"), table_name="user_challenge_progress"
    )
    op.drop_table("user_challenge_progress")
    op.drop_table("challenges")
    op.drop_index(op.f("ix_user_achievements_achievement_id"), table_name="user_achievements")
    op.drop_table("user_achievements")
    op.drop_table("achievements")
    op.drop_index("ix_user_gamification_state_leaderboard", table_name="user_gamification_state")
    op.drop_table("user_gamification_state")
    op.drop_index("ix_xp_events_user_created", table_name="xp_events")
    op.drop_table("xp_events")
