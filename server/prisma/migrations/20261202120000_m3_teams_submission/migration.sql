-- CreateEnum
CREATE TYPE "deliverable_kind" AS ENUM ('file', 'repo', 'url', 'text');

-- CreateEnum
CREATE TYPE "team_invite_status" AS ENUM ('pending', 'accepted', 'declined', 'cancelled');

-- CreateEnum
CREATE TYPE "submission_status" AS ENUM ('draft', 'submitted');

-- CreateEnum
CREATE TYPE "processing_state" AS ENUM ('received', 'scanned', 'waiting_checks', 'failed');

-- CreateEnum
CREATE TYPE "claim_verdict" AS ENUM ('confirm', 'dispute');

-- AlterTable
ALTER TABLE "assessments" ADD COLUMN     "auto_locked_at" TIMESTAMPTZ,
ADD COLUMN     "auto_nudges" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cross_section_teams" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "teams_locked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "deliverable_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "deliverable_kind" NOT NULL,
    "label" TEXT NOT NULL,
    "help" TEXT NOT NULL DEFAULT '',
    "required" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL DEFAULT '{}',
    "removed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverable_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverable_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverable_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_members" (
    "team_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "added_by" UUID,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_members_pkey" PRIMARY KEY ("team_id","user_id")
);

-- CreateTable
CREATE TABLE "team_invites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "team_id" UUID NOT NULL,
    "invitee_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "status" "team_invite_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "owner_key" UUID NOT NULL,
    "team_id" UUID,
    "user_id" UUID,
    "status" "submission_status" NOT NULL DEFAULT 'draft',
    "answers" JSONB NOT NULL DEFAULT '{}',
    "processing" "processing_state",
    "processing_note" TEXT,
    "needs_update" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mime" TEXT NOT NULL DEFAULT 'application/octet-stream',
    "sha256" TEXT,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "receipt_code" TEXT NOT NULL,
    "submitted_by" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "late_days" INTEGER NOT NULL DEFAULT 0,
    "penalty_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fingerprint" TEXT NOT NULL,
    "files" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "parts" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "submission_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_parts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "owner_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "module_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "part_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "verdict" "claim_verdict" NOT NULL,
    "reason" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "resolved_by" UUID,
    "resolution" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "declarations" (
    "submission_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "declarations_pkey" PRIMARY KEY ("submission_id","user_id")
);

-- CreateTable
CREATE TABLE "nudges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "sent_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nudges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deliverable_items_assessment_id_idx" ON "deliverable_items"("assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "teams_assessment_id_name_key" ON "teams"("assessment_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "team_members_assessment_id_user_id_key" ON "team_members"("assessment_id", "user_id");

-- CreateIndex
CREATE INDEX "team_invites_invitee_id_status_idx" ON "team_invites"("invitee_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_assessment_id_owner_key_key" ON "submissions"("assessment_id", "owner_key");

-- CreateIndex
CREATE INDEX "submission_files_submission_id_idx" ON "submission_files"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_versions_receipt_code_key" ON "submission_versions"("receipt_code");

-- CreateIndex
CREATE UNIQUE INDEX "submission_versions_submission_id_number_key" ON "submission_versions"("submission_id", "number");

-- CreateIndex
CREATE INDEX "module_parts_submission_id_idx" ON "module_parts"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_reviews_part_id_reviewer_id_key" ON "claim_reviews"("part_id", "reviewer_id");

-- CreateIndex
CREATE INDEX "nudges_assessment_id_user_id_idx" ON "nudges"("assessment_id", "user_id");

-- AddForeignKey
ALTER TABLE "deliverable_items" ADD CONSTRAINT "deliverable_items_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_revisions" ADD CONSTRAINT "deliverable_revisions_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_files" ADD CONSTRAINT "submission_files_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_versions" ADD CONSTRAINT "submission_versions_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_parts" ADD CONSTRAINT "module_parts_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_parts" ADD CONSTRAINT "module_parts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_reviews" ADD CONSTRAINT "claim_reviews_part_id_fkey" FOREIGN KEY ("part_id") REFERENCES "module_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "declarations" ADD CONSTRAINT "declarations_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nudges" ADD CONSTRAINT "nudges_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing assessments get the default "What to submit" set.
INSERT INTO "deliverable_items" ("assessment_id", "position", "kind", "label", "help", "required", "config")
SELECT a.id, 0, 'file', 'Project files', 'Your report and any supporting files.', true, '{"types":["pdf","docx","zip"],"maxMb":50,"maxFiles":5}'::jsonb FROM "assessments" a;
INSERT INTO "deliverable_items" ("assessment_id", "position", "kind", "label", "help", "required", "config")
SELECT a.id, 1, 'repo', 'Code repository', 'A public GitHub repository, if you wrote code.', false, '{}'::jsonb FROM "assessments" a;
