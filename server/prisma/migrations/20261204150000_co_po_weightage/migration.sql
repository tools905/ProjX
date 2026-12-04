-- CO-PO mapping moves from a 1..3 strength to a weightage (%) per PO; a mapped CO's weightages add up to 100.
-- Existing rows are converted per CO in proportion to their old strengths (e.g. 3/2/1 -> 50/33/17).
-- Only COs that are still on the old scale (every strength <= 3, total not 100) are touched, so this is safe to re-run.
WITH old AS (
  SELECT course_outcome_id FROM co_po GROUP BY course_outcome_id HAVING MAX(strength) <= 3 AND SUM(strength) <> 100
), share AS (
  SELECT c.course_outcome_id, c.outcome_id,
         FLOOR(c.strength * 100.0 / SUM(c.strength) OVER (PARTITION BY c.course_outcome_id))::int AS pct,
         ROW_NUMBER() OVER (PARTITION BY c.course_outcome_id ORDER BY c.strength DESC, c.outcome_id) AS rn
  FROM co_po c JOIN old o ON o.course_outcome_id = c.course_outcome_id
), fixed AS (
  SELECT s.course_outcome_id, s.outcome_id,
         s.pct + CASE WHEN s.rn = 1 THEN 100 - SUM(s.pct) OVER (PARTITION BY s.course_outcome_id) ELSE 0 END AS pct
  FROM share s
)
UPDATE co_po c SET strength = GREATEST(1, f.pct)
FROM fixed f WHERE f.course_outcome_id = c.course_outcome_id AND f.outcome_id = c.outcome_id;

ALTER TABLE co_po ADD CONSTRAINT co_po_weight_pct CHECK (strength BETWEEN 1 AND 100);
