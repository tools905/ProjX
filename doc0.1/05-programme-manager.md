# 5. The programme manager

> Status: **built.** In the menu: **Overview** (programme admin). Read-only.

The programme manager does not mark anything. Their job is to **see everything** and **download reports**.

## One dashboard: "Overview"

### A. By faculty member

One row per faculty member:

| Faculty | Batches | Students | Assessments | Submitted | Evaluated | Published | Grievances (open / upheld / rejected) | Projects flagged "Check" |
|---|---|---|---|---|---|---|---|---|

The **Batches** tab lists every batch with its faculty member.

### B. By batch

One row per batch:

| Batch | Faculty | Students | Teams | Submitted | Average mark | Highest | Lowest | Grievances | Copying flags |
|---|---|---|---|---|---|---|---|---|---|

The **Rankings** tab: pick any assessment to see its ranking (the same numbers faculty see, read-only).

### C. Grievances

Every grievance across the programme: student, faculty, assessment, criterion, what they said, status, ruling, days open. Filters: open only, by faculty, by batch.

### D. Learning loop log

Every clarification added from an upheld grievance: which assessment, which criterion, the rule, who added it, and how many projects were marked again. This shows how the AI is learning.

## Downloads (Excel)

Every table above has a **Download Excel** button. Plus one **"Download everything"** workbook with one sheet each:

1. Faculty summary
2. Batch summary
3. Rankings: one sheet per marked assessment (rank, team/student, members, IDs, every criterion mark, penalties, copying %, final)
4. Grievances
5. Learning loop (clarifications)

## Rules

- Read-only: the programme manager cannot change marks.
- Students' gender and IDs appear only where needed (never in AI data).
- Every download is recorded in the audit log.
