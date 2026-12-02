# M2 Web: Assessment Builder & Rubric

**Features:** F-ASMT-01 to 03, F-RUB-01 to 03, F-VIVA-01, F-VIVA-02; student brief (Journey step 2).

## Faculty: builder wizard `/faculty/courses/[id]/assessments/new` then `/faculty/assessments/[id]`
Stepper with autosave to draft (debounced `PATCH`), and each step can be revisited:
1. **Basics**: title, type, individual/team (team min/max, team lock date), syllabus/brief (markdown editor with preview), deliverables list (name, required, accepted file types).
2. **Dates & late policy**: opens, due, viva due (date-time pickers in the institution time zone, shown with the user's local time hint). Late policy inherits the programme default, with an override toggle.
3. **Exclusions**: upload starter code or templates (multi-file). Each is listed with its fingerprint status.
4. **Rubric**:
   - "Start from template" picker (programme templates with preview drawer) or "Blank".
   - Criteria list (drag to reorder via dnd-kit): title, description, max points, weight %, scope (Report/Viva/Both), levels editor (label, points, descriptor), CO chips.
   - **Weight bar** at the top shows the total. It is red when ≠ 100%.
   - **Suggest mapping** button → `POST suggest-mapping` → a review drawer with suggested COs/weights and reasons for each criterion. Accept all, accept one by one, or dismiss.
   - **Matrix preview** tab: criteria × COs weights and the derived criteria × POs heat table.
5. **Viva**: enable toggle, duration range slider (min/max), own-part split slider (50 to 90%, default 70), warm-up toggle, language, voice preset, attempts, practice viva toggle, focus topics (chips), instructions for students. "Try it" opens **Test mode** (upload a sample file → opens the viva room in test mode from M5, with the transcript only shown to faculty).
6. **Review & publish**: a checklist from the server validator (each issue links to its step). Publish button (disabled for TA) with a confirm dialog: "Students will be notified. Rubric changes after this require a reason."

Assessment overview tabs after publish: Setup (read-only + "Revise rubric" needing a reason), Teams, Tracker, Queue, Appeals, Reports.

## Admin: `/admin/templates`
List, create and edit rubric templates (same rubric editor component, no CO mapping because COs are course-specific, only PO hints). Publish/unpublish.

## Student: brief `/student/assessments/[id]`
- Header: title, course, status chip (Not started · Draft · Submitted · Viva ready · Viva done · Graded).
- Sections: What to submit (deliverables), Deadlines (countdown, late policy in plain words), Rubric (criteria, levels, COs), Viva rules (length, own-part focus, practice available, consent note), Team (size, lock date).
- Primary CTA changes with state: Form team → Submit → Take viva → View results.

## Student: `/student`: My assessments (landing)
Cards grouped Due soon / Submitted / Graded, with deadline countdowns and status chips. Empty state: "Nothing assigned yet".

## Components
`RubricEditor`, `CriterionRow`, `LevelsEditor`, `WeightBar`, `CoChips`, `MappingSuggestionDrawer`, `MatrixHeatTable`, `VivaConfigForm`, `PublishChecklist`, `AssessmentStatusChip`, `Countdown`.

## Tasks
- [ ] M2-WEB-01 Wizard shell + autosave + step validation
- [ ] M2-WEB-02 Basics + deliverables + markdown editor
- [ ] M2-WEB-03 Dates + late policy override
- [ ] M2-WEB-04 Exclusion uploads
- [ ] M2-WEB-05 RubricEditor with reorder, levels, weight bar
- [ ] M2-WEB-06 Template picker + admin templates page
- [ ] M2-WEB-07 Suggest-mapping drawer + matrix preview
- [ ] M2-WEB-08 Viva config + test mode entry
- [ ] M2-WEB-09 Publish checklist + confirm + TA disabled state
- [ ] M2-WEB-10 Post-publish overview tabs + rubric revision with reason
- [ ] M2-WEB-11 Student My assessments + brief page

## Tests
Playwright: create a team assessment from a template → fix the weight error → accept suggestions → publish → the student sees it on their landing page. Unit tests for WeightBar maths and level-points ordering.

## Acceptance criteria
- A faculty member builds and publishes an assessment from a template in under 5 minutes.
- Leaving the wizard and coming back keeps all draft data.
- The student brief shows no faculty-only data (checked against the API response shape).
