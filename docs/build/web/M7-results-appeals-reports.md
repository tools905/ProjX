# M7 Web: Results, Appeals, Reports & Notifications

**Features:** F-GRADE-04 (publish), F-RES-01, F-APL-01 to 03, F-RPT-01 to 05, F-NOTIF-01 to 02.

## Faculty
- **Publish grades** (Queue tab header): enabled when there are approved scorecards. A dialog lists unapproved ones (excluded) and asks to confirm, with an appeal window preview. After publish, the tab shows "Published on …", with export buttons.
- **Appeals tab**: list (student, criteria, status, days left). Detail: the student's reason, the original evidence card side by side, response editor, actions: Uphold (edit scores inline), Partially uphold, Reject, Grant viva retake. SLA indicator.
- **Reports tab**: "Course CO attainment" (PDF/XLSX), "LMS export" (format picker: Generic CSV / Moodle / Canvas). Each request shows job progress → download.

## Admin
- `/admin/reports`: report builder: kind (CO-PO attainment, NBA SAR tables, NAAC 2.6 pack), term, courses → generate → history table with downloads and parameters. On-page preview of the attainment charts (CO bars vs target, PO heat matrix).
- `/admin/audit`: filters (date range, actor, action, entity), virtualised table, row detail (before/after diff), export CSV with file hash shown.

## Student
- `/student/assessments/[id]/results`: total + grade, per-criterion cards (points, level descriptor, short faculty feedback), feedback memo, late penalty line, optional badge ("Verified skill: …"), and visibility-conditional integrity info. "Raise an appeal" (with the days left) or the appeal status.
- `/student/assessments/[id]/appeal`: choose criteria (checkboxes), reason (min 50 chars, counter), optional attachments, preview → submit. Status timeline: Submitted → In review → Answered (with the response and any score change).

## Notifications (all roles)
- **Bell** in header: unread count (Realtime `user:<id>`), dropdown of the latest 10, "Mark all read", "See all".
- `/notifications`: paginated list, filters (unread/all, type), each item deep-links.
- `/settings/notifications`: matrix of event type × (Email, Push) toggles. Mandatory events (receipt, grades published) are locked on, with a tooltip.

## Tasks
- [ ] M7-WEB-01 Publish grades dialog + post-publish state
- [ ] M7-WEB-02 Faculty appeals list + detail + response actions
- [ ] M7-WEB-03 Faculty reports tab (CO attainment, LMS export)
- [ ] M7-WEB-04 Admin report builder + history + charts preview
- [ ] M7-WEB-05 Audit log viewer + export
- [ ] M7-WEB-06 Student results page
- [ ] M7-WEB-07 Student appeal form + status timeline
- [ ] M7-WEB-08 Notification bell + Realtime + list page
- [ ] M7-WEB-09 Notification preferences

## Tests
Playwright: publish → the student sees results → appeals → faculty upholds → the student sees the new score. Report generated and downloaded (file type/size assertions). The bell updates within 2 seconds of a server event.

## Acceptance criteria
- Before publish, student result routes show "Results not yet published" (never partial data).
- The admin generates a programme CO-PO PDF for the seed term in under 1 minute.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Student **Appeals and grievances drawer** (W-STU-15m) replaces a separate appeal page: two explainer cards, tabs, tracker cards, Add evidence / Add details / Withdraw; appeal form asks for the requested grade (not criteria checkboxes).
- Faculty Appeals (W-FAC-08): KPIs, tabs, evidence filter, sort by gap, split button (Keep grade and reply ▾ Revise grade, Re-evaluation, Ask for more evidence), Reopen, pager.
- Admin **Grievances** (W-ADM-09) and **Privacy and data** (W-ADM-10): data requests with due dates and actions, consent percentages, protections, access log export, privacy report download.
- Reports page as an accordion with inline report previews (W-ADM-08).
