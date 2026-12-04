-- F-PROG-12: faculty can archive a course (hidden from their dashboards, data kept).
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMPTZ;
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "archived_by" UUID;
