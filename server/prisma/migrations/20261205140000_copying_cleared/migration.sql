-- Faculty can clear an automatic copying penalty with a reason (5 Dec 2026). Faculty decisions win over the automatic check.
ALTER TABLE "evaluations" ADD COLUMN "copying_cleared_by" UUID, ADD COLUMN "copying_cleared_reason" TEXT;
