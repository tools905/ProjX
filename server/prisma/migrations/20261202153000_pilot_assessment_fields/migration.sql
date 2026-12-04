-- AlterTable
ALTER TABLE "assessments" ADD COLUMN     "results_published_at" TIMESTAMPTZ,
ADD COLUMN     "similarity_penalty_pct" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "similarity_threshold" INTEGER NOT NULL DEFAULT 40,
ADD COLUMN     "understanding" JSONB;

