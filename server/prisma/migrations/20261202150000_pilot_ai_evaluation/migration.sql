-- CreateEnum
CREATE TYPE "evaluation_state" AS ENUM ('queued', 'running', 'done', 'failed');

-- CreateEnum
CREATE TYPE "grievance_state" AS ENUM ('open', 'upheld', 'rejected');

-- AlterTable
ALTER TABLE "rubric_criteria" ADD COLUMN     "guide" JSONB;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "admission_no" TEXT,
ADD COLUMN     "gender" TEXT;

-- CreateTable
CREATE TABLE "sources_of_truth" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sources_of_truth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_texts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "parts" JSONB NOT NULL,
    "chars" INTEGER NOT NULL,
    "git" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_texts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "truth_version" INTEGER NOT NULL,
    "state" "evaluation_state" NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "total" DOUBLE PRECISION,
    "similarity_pct" DOUBLE PRECISION,
    "penalty_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "late_penalty_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "final" DOUBLE PRECISION,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "summary" TEXT,
    "contributions" JSONB NOT NULL DEFAULT '[]',
    "current" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,

    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "criterion_scores" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "evaluation_id" UUID NOT NULL,
    "criterion_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "max" DOUBLE PRECISION NOT NULL,
    "score_a" DOUBLE PRECISION NOT NULL,
    "score_b" DOUBLE PRECISION NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "red" BOOLEAN NOT NULL DEFAULT false,
    "reasoning" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "adjusted" DOUBLE PRECISION,
    "adjust_reason" TEXT,
    "adjusted_by" UUID,

    CONSTRAINT "criterion_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "similarity_matches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "a_id" UUID NOT NULL,
    "b_id" UUID NOT NULL,
    "pct" DOUBLE PRECISION NOT NULL,
    "passages" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "similarity_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "evaluation_id" UUID NOT NULL,
    "score_id" UUID,
    "raised_by" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "state" "grievance_state" NOT NULL DEFAULT 'open',
    "ruling" TEXT,
    "clarification" TEXT,
    "ruled_by" UUID,
    "ruled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grievances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_calls" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "ms" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "error" TEXT,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sources_of_truth_assessment_id_version_key" ON "sources_of_truth"("assessment_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "submission_texts_submission_id_version_key" ON "submission_texts"("submission_id", "version");

-- CreateIndex
CREATE INDEX "evaluations_assessment_id_current_idx" ON "evaluations"("assessment_id", "current");

-- CreateIndex
CREATE INDEX "evaluations_submission_id_idx" ON "evaluations"("submission_id");

-- CreateIndex
CREATE INDEX "criterion_scores_evaluation_id_idx" ON "criterion_scores"("evaluation_id");

-- CreateIndex
CREATE UNIQUE INDEX "similarity_matches_assessment_id_a_id_b_id_key" ON "similarity_matches"("assessment_id", "a_id", "b_id");

-- CreateIndex
CREATE INDEX "grievances_evaluation_id_idx" ON "grievances"("evaluation_id");

-- CreateIndex
CREATE INDEX "ai_calls_created_at_idx" ON "ai_calls"("created_at");

-- AddForeignKey
ALTER TABLE "sources_of_truth" ADD CONSTRAINT "sources_of_truth_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "similarity_matches" ADD CONSTRAINT "similarity_matches_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_score_id_fkey" FOREIGN KEY ("score_id") REFERENCES "criterion_scores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

