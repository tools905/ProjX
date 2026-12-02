# M4 Backend: Integrity Engine

**Goal:** check every submission in the background and turn the results into integrity lights that are easy to read.
**Features:** F-INT-01 Text extraction, F-INT-02 Intra-batch text similarity (excluding starter code/templates, BR-08), F-INT-03 Code similarity, F-INT-04 Web similarity, F-INT-05 Citation verification, F-INT-06 Git authorship / contribution evidence, F-INT-07 Traffic lights (BR-13, BR-26).

## Data model
| Table | Key columns |
|---|---|
| `submission_chunks` | id, submission_id, file_id, ord, text, tokens, simhash bigint, embedding vector(768) (pgvector) |
| `fingerprints` | submission_id, kind (`text`,`code`), hash bigint, position. Index on (assessment_id, hash) |
| `similarity_matches` | submission_id, other_submission_id nullable, source_url nullable, kind (`batch`,`code`,`web`), score_pct, spans jsonb [{mine:[s,e], theirs:[s,e]}] |
| `citations` | id, submission_id, raw, parsed jsonb, doi, status (`verified`,`mismatch`,`not_found`,`unparseable`), matched jsonb, source (`crossref`,`openalex`) |
| `contribution_evidence` | submission_id, user_id, git_commits, git_lines_added, files_touched[], claim_overlap_pct |
| `integrity_reports` | submission_id, similarity_pct, top_sources jsonb, citation_flags int, light (`green`,`amber`,`red`), reasons[], computed_at, policy_version |

## Algorithms
- **Text batch similarity:** normalise (lowercase, strip quotes and references section), 5-gram word shingles, winnowing (k=5, w=4) fingerprints. Matches against every other submission in the same assessment, plus the previous 3 terms of the same course when they exist. Excluded template fingerprints are removed. Score = matched tokens / total tokens. Spans are saved for highlighting.
- **Code similarity:** tokenise with tree-sitter (py, js/ts, java, c/cpp) and normalise identifiers and literals. Winnowing over the token stream (the MOSS approach). Starter code is excluded. Files under 20 tokens are ignored.
- **Web similarity:** the MVP uses chunk sampling. 10 distinctive sentences per submission (by highest TF-IDF) go to Gemini with Google Search grounding, and results are confirmed with fuzzy match ≥ 0.8. Labelled "indicative" in the UI. A provider such as Copyleaks can plug into the same interface later.
- **Citations:** take the references section, using regex plus Gemini Flash structured parse as fallback. Look up the DOI on Crossref, otherwise run a title+author search on Crossref and then OpenAlex. Match = title similarity ≥ 0.9 and year ±1. `not_found` flags a possible hallucination.
- **Contribution:** Git commits per author mapped to students via email/username mapping (students confirm their GitHub handle at submit). Overlap between each student's claimed paths and the files they changed in commits.
- **Light (BR-13, BR-26):** red when similarity > `similarity_red_pct`, OR `not_found` citations ≥ 3, OR authorship confidence (from M6) < `authorship_red_pct`, OR model disagreement (BR-24, from M6). Amber when similarity ≥ `similarity_amber_pct`, or authorship < `authorship_amber_pct`, or 1 to 2 citation flags, or an unresolved claim dispute. Otherwise green. Reasons are stored as human sentences.

## Jobs
`integrity.fingerprint` → `integrity.batch_similarity` (runs when all on-time submissions are fingerprinted or at the deadline, then incrementally for late ones) → `integrity.code_similarity` → `integrity.web_similarity` (rate-limited queue, concurrency 2) → `integrity.citations` (Crossref polite pool, 5 rps) → `integrity.contribution` → `integrity.summarise`. Each job is idempotent per (submission, policy_version). Viva unlock waits only for fingerprint + citations, so students are not blocked on batch-wide jobs.

## API
- `GET /v1/submissions/:id/integrity` (faculty): report, matches with spans, citations list.
- `GET /v1/submissions/:id/integrity/compare/:otherId`: side-by-side highlighted text (faculty only; other student's identity shown).
- `GET /v1/assessments/:id/integrity/summary`: distribution for admin trends.
- `GET /v1/programmes/:id/integrity-trends?term=`: courses × light counts.
- Students never see raw matches unless `student_visibility.similarity=true`.

## Tasks
- [ ] M4-BE-01 pgvector + tables + indexes
- [ ] M4-BE-02 Normaliser + shingling + winnowing lib in packages/shared (pure, fully unit-tested)
- [ ] M4-BE-03 Template/starter exclusion fingerprints
- [ ] M4-BE-04 Batch similarity job + spans
- [ ] M4-BE-05 tree-sitter code tokeniser + code similarity
- [ ] M4-BE-06 Web similarity (Gemini grounded) behind `IntegrityWebProvider` interface
- [ ] M4-BE-07 Citation extractor + Crossref/OpenAlex verifier + cache table
- [ ] M4-BE-08 Git contribution analysis
- [ ] M4-BE-09 Summariser + light rules from policy + reasons
- [ ] M4-BE-10 Faculty endpoints + compare view + admin trends
- [ ] M4-BE-11 Load test: 150 submissions × 20 pages finish all jobs < 20 min on free tiers

## Acceptance criteria
- A seeded pair of near-duplicate reports scores ≥ 70% against each other, with highlighted spans. Starter code alone scores 0%.
- Three made-up references are flagged `not_found`, and a real DOI is `verified`.
- The light and reasons match the policy thresholds, and they change when the admin changes thresholds for new assessments only.
