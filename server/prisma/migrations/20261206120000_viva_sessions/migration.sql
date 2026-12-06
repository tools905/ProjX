-- AI viva sessions (6 Dec 2026): one per student per submitted version.
CREATE TABLE "viva_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "assessment_id" UUID NOT NULL,
  "submission_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "user_id" UUID NOT NULL,
  "opens_at" TIMESTAMPTZ NOT NULL,
  "closes_at" TIMESTAMPTZ NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "questions" JSONB NOT NULL DEFAULT '[]',
  "consent_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ,
  "ended_at" TIMESTAMPTZ,
  "transcript" JSONB NOT NULL DEFAULT '[]',
  "snapshots" JSONB NOT NULL DEFAULT '[]',
  "scoring" TEXT,
  "score_a" DOUBLE PRECISION,
  "score_b" DOUBLE PRECISION,
  "score" DOUBLE PRECISION,
  "red" BOOLEAN NOT NULL DEFAULT false,
  "reasoning" TEXT,
  "evidence" JSONB NOT NULL DEFAULT '[]',
  "adjusted" DOUBLE PRECISION,
  "adjust_reason" TEXT,
  "adjusted_by" UUID,
  "notified_open" BOOLEAN NOT NULL DEFAULT false,
  "reminded_close" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "viva_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "viva_sessions_submission_id_version_user_id_key" ON "viva_sessions"("submission_id", "version", "user_id");
CREATE INDEX "viva_sessions_assessment_id_idx" ON "viva_sessions"("assessment_id");
CREATE INDEX "viva_sessions_user_id_idx" ON "viva_sessions"("user_id");
CREATE INDEX "viva_sessions_status_opens_at_idx" ON "viva_sessions"("status", "opens_at");
