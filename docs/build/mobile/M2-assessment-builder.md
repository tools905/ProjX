# M2 Mobile: Assessments (student brief; builder is web-only)

**Features:** F-SUB-01 assessment brief (student side of published assessments). F-ASMT-01 faculty course/assessment overview, read-only.

## Student screens
- **Assessments tab (landing)**: sections Due soon / Submitted / Graded, each card with course, title, status chip, deadline countdown (relative + absolute on long-press), CTA hint. Pull-to-refresh. Empty state.
- **Assessment brief**: collapsible sections: What to submit, Deadlines (countdown, late policy in words), Rubric (criteria accordion with levels and CO tags), Viva rules (length, own-part focus, practice availability), Team (size, lock date). A sticky bottom CTA changes with state (Form team / Submit / Take viva / View results).
- Add deadline to calendar (`expo-calendar`, optional, asks permission when tapped).

## Faculty screens
- Assessment overview (read-only): dates, mode, rubric summary, publish status, "Edit on web".

## Tasks
- [ ] M2-MOB-01 Student Assessments tab with grouping + countdowns
- [ ] M2-MOB-02 Brief screen with accordions + state-based sticky CTA
- [ ] M2-MOB-03 Add-to-calendar action
- [ ] M2-MOB-04 Faculty read-only assessment overview

## Tests
RNTL: the CTA changes correctly for each status. Snapshot of the rubric accordion with 10 criteria.

## Acceptance criteria
- A published assessment shows up on mobile within the pull-to-refresh or push-notification cycle. The brief can be read with the largest dynamic type setting.
