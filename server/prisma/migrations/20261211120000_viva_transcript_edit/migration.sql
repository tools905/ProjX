-- F-VIVA-08: one-time transcript edit after the viva, in a window scaled to the viva length.
ALTER TABLE "viva_sessions" ADD COLUMN "edit_until" TIMESTAMPTZ;
ALTER TABLE "viva_sessions" ADD COLUMN "transcript_edited_at" TIMESTAMPTZ;
ALTER TABLE "viva_sessions" ADD COLUMN "original_transcript" JSONB;
