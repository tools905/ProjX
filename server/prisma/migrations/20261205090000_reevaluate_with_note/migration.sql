-- Re-evaluation with a faculty comment (5 Dec 2026): the new marks wait as a proposal until faculty keep them.
ALTER TABLE "evaluations" ADD COLUMN IF NOT EXISTS "note" TEXT;
ALTER TABLE "evaluations" ADD COLUMN IF NOT EXISTS "proposal" BOOLEAN NOT NULL DEFAULT false;
