# Information architecture

Taken from the approved prototype ([`source/projx-prototype.html`](source/projx-prototype.html)): the `NAV`, `SETTINGS` and `ROUTES` tables, the header and the notification lists. Screen IDs refer to [04-screen-inventory.md](04-screen-inventory.md).

## Shell (all signed-in roles)

- **Sidebar (web ≥ 761px):** ProjX logo → organisation card (institution name + role) → role nav → signed-in user at the bottom.
- **Bottom nav (≤ 760px and the native app):** the same nav items as a row of icons with short labels (see [02 §4](02-design-system.md#4-responsive-behaviour)).
- **Top bar (60px):** breadcrumb on the left (Student: institution · programme · semester; Faculty: batch · course; Admin: institution · programmes · term). On the right: **Role** select (only shown when the user holds more than one role, F-AUTH-02), theme toggle, **Appeals and grievances** icon with an open-items count (students only), **bell** (notifications menu with "Mark all as read"), **avatar menu** (name, role, Profile and settings, Sign out).
- Every page title has an **"i" button** that opens "About this page / What you can do here".
- Landing page after sign-in: Student → My assessments, Faculty → My courses, Programme admin → Programme dashboard.

## Student

| Nav item (order) | Screen | Notes |
|---|---|---|
| My assessments | W-STU-01 | Landing page. Table of every assessment with the 5-step progress bar and the next action |
| Overview | W-STU-02 | Next-step banner, KPIs, coming up, recent activity |
| Viva | W-STU-07 → 13 | Opens the viva for the current assessment (check → brief → warm-up → questions → review → done) |
| Results | W-STU-14 | Published grades only |

Reached from inside, not in the nav: Assessment brief and team (W-STU-03), Submit work (W-STU-04), Submitted (W-STU-05), Receipt and module claims (W-STU-06).
Overlay: **Appeals and grievances** drawer (W-STU-15) from the header icon, from "Raise an appeal" on Results, from "Request text-only" on the viva check, and from the "Appeal answered" notification.

Student notifications (bell): Viva unlocked · Submission received · Team invite · Deadline in 48 hours · Grades published · Appeal answered.

## Faculty

| Nav item (order) | Screen | Notes |
|---|---|---|
| My courses | W-FAC-01 | Landing. Batch selector, KPIs, needs your attention, coming up, course outcomes, assessments table |
| Students | W-FAC-02 | All students grouped by batch, filter by status |
| Grading queue | W-FAC-06 | Per batch; red cases first |
| Appeals | W-FAC-08 | Grade appeals returned to this faculty member |
| Assessments | W-FAC-03 | All assessments across batches |

Reached from inside: Student profile (W-FAC-02a, from any student name), Create / Edit assessment (W-FAC-04, from "New assessment" or Edit), Teams (W-FAC-05, assessment kebab → Manage teams), Submission tracker (W-FAC-05a, kebab → Submission tracker), Evidence card (W-FAC-07, from Review / Open evidence).
The **batch selector** in page headers (My courses, Grading queue, Tracker) sets the current batch for the session and the breadcrumb.

Faculty notifications: Red integrity case ready (daily digest) · Appeal raised · Teammate disputes a module claim · Processing failed · All vivas done, queue ready.

### Teaching assistant
The prototype includes a TA home ("My review work", W-TA-01) and TA variants of the queue and assessments (view only, "Send to faculty" instead of Approve), but the TA role is not exposed in the demo role switcher. TAs use the Faculty nav with Appeals hidden.

## Programme admin

| Nav item (order) | Screen | Notes |
|---|---|---|
| Programme dashboard | W-ADM-01 | Landing |
| Rosters | W-ADM-04 | 4-step import wizard + recent imports |
| Outcomes | W-ADM-03 | Programme goals (POs/PSOs) + CO-PO matrix per course + CO proposals |
| Rubric templates | W-ADM-07 | Expandable list → template editor (W-ADM-07a) |
| Reports | W-ADM-08 | Expandable reports + audit log |
| Grievances | W-ADM-09 | Inbox of non-grade problems |
| Privacy and data | W-ADM-10 | DPDP data requests, consent, protections, access log |
| Students | W-FAC-02 (admin variant) | Same page as faculty, with Add / Edit / Remove |
| Settings | W-ADM-02 | Opens **Term setup**; a sub-nav (and tabs at the top of the page) lists **Term setup**, **People and roles** (W-ADM-05), **Policies** (W-ADM-06) |

Admin notifications: Grading overdue · Roster import finished with errors · New grievance.

Programme admin is web only. The native app shows "Use ProjX on the web for admin tasks".

## Sitemap

```mermaid
flowchart LR
  SI[Sign in W-SH-01] --> R{Role}
  R --> S1[My assessments]
  S1 --> S3[Brief and team] & S4[Submit] & S6[Receipt and claims] & S7[Viva] & S14[Results]
  S4 --> S5[Submitted]
  S14 --> HB[[Appeals and grievances drawer]]
  S7 --> S13[Viva submitted]
  R --> F1[My courses]
  F1 --> F2[Students] --> F2a[Student profile]
  F1 --> F3[Assessments] --> F4[Create assessment] & F5[Teams] & F5a[Tracker]
  F1 --> F6[Grading queue] --> F7[Evidence card]
  F1 --> F8[Appeals] --> F7
  R --> A1[Programme dashboard]
  A1 --> A5[Rosters] & A3[Outcomes] & A8[Rubric templates] & A9[Reports] & A10[Grievances] & A11[Privacy and data] & F2
  A1 --> AS[Settings] --> A2[Term setup] & A6[People and roles] & A7[Policies]
```

## Mobile app (Expo)

| Role | Tabs | Notes |
|---|---|---|
| Student | My assessments · Overview · Viva · Results | Same four items as the web nav; appeals and grievances open as a full-screen sheet from the header icon |
| Faculty (light) | My courses · Grading queue · Appeals | Students, Assessments, builder, teams and tracker stay on the web (tracker read-only in the app, P1) |
| TA | Grading queue (read and suggest) | |
| Programme admin | – | Web only |
