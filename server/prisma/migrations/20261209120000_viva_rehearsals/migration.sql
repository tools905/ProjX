-- F-VIVA-06: the dummy viva on Viva setup, once per student per day (India time). Additive; drop the table to revert.
CREATE TABLE "viva_rehearsals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,
    CONSTRAINT "viva_rehearsals_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "viva_rehearsals_user_id_day_key" ON "viva_rehearsals"("user_id", "day");
