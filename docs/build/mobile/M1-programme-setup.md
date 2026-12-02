# M1 Mobile: Programme Setup (faculty course view only)

Programme setup is **admin web-only**. On mobile, M1 delivers only the faculty landing page that uses M1 data.

**Features:** F-PROG-07 (read for faculty), faculty "My courses" (F-ASMT-01).

## Screens
- **Courses tab (faculty landing)**: course cards (code, name, sections, students, "N to grade" badge), pull-to-refresh, empty state ("No courses assigned. Your programme admin assigns courses.").
- **Course detail**: assessments list with status and progress bars (submitted / viva / graded), COs read-only list (expandable), "Open on web to edit" link.

## Tasks
- [ ] M1-MOB-01 Faculty Courses tab with counts + empty/error/offline states
- [ ] M1-MOB-02 Course detail with assessments + read-only COs
- [ ] M1-MOB-03 "Open on web" handoff helper (opens the matching web URL)

## Acceptance criteria
- Faculty see the same course counts as on web. Data is cached and shown offline with a timestamp.
