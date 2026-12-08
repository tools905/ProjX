-- F-EVAL-11: provenance on every criterion score. Nullable: rows marked before this have no record of it.
ALTER TABLE "criterion_scores" ADD COLUMN "model_a" TEXT;
ALTER TABLE "criterion_scores" ADD COLUMN "model_b" TEXT;
ALTER TABLE "criterion_scores" ADD COLUMN "prompt_version" TEXT;
ALTER TABLE "criterion_scores" ADD COLUMN "fallback_used" BOOLEAN NOT NULL DEFAULT false;
