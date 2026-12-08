-- Phase 1 rest (6 Dec 2026): integrity report per evaluation; practice viva, authorship confidence and faculty calibration on viva sessions.
ALTER TABLE "evaluations" ADD COLUMN "integrity" JSONB;
ALTER TABLE "viva_sessions" ADD COLUMN "practice" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "viva_sessions" ADD COLUMN "authorship" DOUBLE PRECISION;
ALTER TABLE "viva_sessions" ADD COLUMN "calib_score" DOUBLE PRECISION;
ALTER TABLE "viva_sessions" ADD COLUMN "calib_by" UUID;
