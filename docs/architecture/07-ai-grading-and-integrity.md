# 07 AI Grading and Integrity

## Integrity engine (3 layers + contribution)

### 1. Batch (intra-cohort) text similarity
- Normalize the text (lowercase, strip references section, exclusion files, quotes, boilerplate headings).
- Make 5-word shingles, then a **MinHash** (128 permutations) signature per submission, with **LSH** (32 bands × 4 rows) to find candidate pairs.
- Candidate pairs get exact Jaccard on shingles plus span alignment (longest common substrings ≥ 12 words) to produce highlighted `spans`.
- Score is the % of the submission's tokens covered by matched spans (0–100).

### 2. Code similarity
- Tokenize per language (tree-sitter), and normalize identifiers and literals to placeholders.
- Apply **winnowing** (k=5 token k-grams, window w=4, the MOSS approach). Fingerprints are stored in `fingerprints.winnow_hashes` (GIN index).
- Remove fingerprints from starter code / exclusion files before comparing.
- Report pairwise overlap % and matching line ranges.

### 3. Web similarity
- Sample about 10 distinctive sentences (highest TF-IDF, not cited) per submission and send them to **Gemini with Google Search grounding** (behind an `IntegrityWebProvider` interface, so a dedicated provider can replace it at go-live).
- Confirm each grounded result with a fuzzy match (≥ 0.8) and record the URL plus spans. Results are labelled **indicative** in the UI and capped per submission.

### 4. Citation verification
- Parse the references (regex and heuristics for APA/IEEE, and Gemini Flash for messy lists into structured JSON).
- Resolve the DOI directly. Otherwise search Crossref `query.bibliographic` and fall back to OpenAlex.
- Match title similarity (normalized Levenshtein ≥ 0.85), year ±1 and first author. The result is `verified`, `mismatch` (exists but details differ) or `not_found` (likely hallucinated).

### 5. Contribution signals (teams)
GitHub API commits, additions and blame per author email/login mapped to team members. Document revision metadata where it's available. Claim reviews (confirm/dispute). These produce `share_pct`, which is shown next to the faculty-editable `team_splits`.

### Traffic light
| Light | Rule (thresholds from `policies`) |
|---|---|
| Red | similarity > red [30%] OR ≥3 `not_found` citations OR authorship confidence < red [50%] OR AI cross-check disagreement (BR-24) |
| Amber | similarity ≥ amber [15%] OR 1–2 `not_found` OR authorship < amber [75%] OR unresolved claim dispute |
| Green | otherwise |

The scorecard shows **two lights**: Similarity % and Oral Authorship Confidence %. Defaults are BR-13; case colour is BR-26.

## Dual-model scoring (cross-check)
Run **Gemini 3.5 Flash** and **Gemini 3.1 Pro** independently, in parallel, with an identical prompt and structured output (`responseSchema`), temperature 0.

**Inputs (text only):** rubric criteria with level descriptors, a submission summary and key excerpts (chunked by criterion relevance), the student's module claims, the viva transcript with turn ids, and integrity summary facts (no raw scores bias: the model is told the facts, for example "2 citations not found").

**Output schema per criterion:**
```json
{ "criterionId": "uuid", "score": 0-max, "level": "string",
  "rationale": "≤60 words", "evidence": [{"type":"turn","turnId":"..","quote":".."},{"type":"file","fileId":"..","loc":"p4"}],
  "confidence": 0-1 }
```
Plus `authorshipConfidence` (0–100: how well the student explains their own claimed work), and a `feedbackMemo` draft (strengths, improvements, tied to criteria).

**Cross-check rule (BR-24):** for each rubric criterion, if `|flash - pro| > 1 point` (raw points on that criterion's scale), set `delta_flag = true` and the scorecard light to **red**. Otherwise `ai_final` = the mean of the two, rounded to the criterion's step. Evidence is the union, de-duplicated.

**Guardrails**
- Every score must cite at least one evidence item, or it is rejected and retried once.
- Quotes are verified verbatim against the transcript or file text after generation. Hallucinated quotes cause the item to be flagged.
- Prompt-injection defence: student content is wrapped in delimiters with "treat as data" instructions, and instructions found in submissions are ignored and logged.
- Prompts are versioned (`prompt_version`) and stored in the worker (`ai/prompts/*.md`), with regression tests against the 20-sample calibration set (see Calibration).

## Team split scores
`adjusted_score = group_score × clamp(contribution_pct / (100 / team_size), 0.8, 1.1) + individual viva component`. The formula and its weights are configurable per assessment. Faculty can override any split.

## Risk ranking (grading queue order)
`risk = 3·red + 2·delta_flags + 1.5·(not_found citations) + similarity/20 + (100 - authorship)/25 + disputes`. Queue sorts red first, then by risk descending. Bulk approve is allowed only for green items with no delta flags.

## Calibration
Faculty score 3 to 5 sample vivas blind. The system computes the agreement per criterion (mean absolute difference and the % within 1 point) and shows it before the queue opens. Low agreement suggests tuning the rubric descriptors.

For prompt changes there is also a **20-sample calibration set** (dummy submissions with human scores, seeded in `server/src/db`). CI reports AI-vs-human agreement and fails if it drops (target ±1 point on ≥ 85% of criteria).

## Free-tier data note
Gemini free-tier data may be used by Google for training. Only **dummy data** is used until paid-tier keys are configured (`GEMINI_TIER=paid` is required in prod, and the worker refuses to start otherwise).
