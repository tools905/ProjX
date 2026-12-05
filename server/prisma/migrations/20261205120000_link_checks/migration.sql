-- Results of testing the links a project submitted (GitHub, n8n, other URLs); the AI reads them when marking.
ALTER TABLE "evaluations" ADD COLUMN IF NOT EXISTS "link_checks" JSONB NOT NULL DEFAULT '[]';
