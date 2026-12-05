-- Link runner (F-EVAL): one row per GitHub/n8n link of a submitted version.
CREATE TABLE "link_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "submission_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "item_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "step" TEXT NOT NULL,
  "output" TEXT NOT NULL,
  "error" TEXT,
  "duration_ms" INTEGER NOT NULL,
  "summary" JSONB,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "link_runs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "link_runs_submission_id_version_item_id_key" ON "link_runs"("submission_id", "version", "item_id");
-- Deny-all RLS like every other table (the API uses the service role).
ALTER TABLE "link_runs" ENABLE ROW LEVEL SECURITY;
