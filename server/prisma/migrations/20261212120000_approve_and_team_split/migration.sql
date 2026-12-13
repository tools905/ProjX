-- Phase 1 gaps (12 Dec 2026): approving clean projects in bulk, and a per-member split of a team's project mark.
ALTER TABLE "evaluations" ADD COLUMN "approved_at" TIMESTAMPTZ;
ALTER TABLE "evaluations" ADD COLUMN "approved_by" UUID;
ALTER TABLE "evaluations" ADD COLUMN "member_adjust" JSONB NOT NULL DEFAULT '{}';
