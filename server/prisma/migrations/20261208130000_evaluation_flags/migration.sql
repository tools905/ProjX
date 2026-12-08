-- F-EVAL-12: reasons an evaluation needs faculty review (e.g. INJECTION_ATTEMPT). Never used in the mark.
ALTER TABLE "evaluations" ADD COLUMN "flags" JSONB NOT NULL DEFAULT '[]';
