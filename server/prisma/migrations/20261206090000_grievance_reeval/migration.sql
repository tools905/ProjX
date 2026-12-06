-- An evaluation run because a grievance was upheld (6 Dec 2026): only the grieved criterion is marked again, and never lower.
ALTER TABLE "evaluations" ADD COLUMN "grievance_id" UUID;
