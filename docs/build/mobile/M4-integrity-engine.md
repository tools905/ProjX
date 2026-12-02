# M4 Mobile: Integrity (summary only)

The full compare view, citation override and admin trends are **web only**. Mobile shows the summaries faculty need to decide whether to grade now or open the web.

**Features:** F-INT-07 display, F-INT-02 to 06 summaries.

## Faculty
- `IntegrityLight` native component with icon + label + reasons list.
- Integrity section in submission detail and evidence card: overall similarity %, Batch / Code / Web breakdown, top 3 sources (names/URLs), citation counts by status (tap → list of flagged references, read-only), contribution overlap % per member.
- "Open full comparison on web" link to the web compare URL.

## Student
Shows similarity / citation info only if policy visibility allows, with the same neutral wording as web.

## Tasks
- [ ] M4-MOB-01 Native IntegrityLight + reasons
- [ ] M4-MOB-02 Integrity summary section (shared by tracker detail and evidence card)
- [ ] M4-MOB-03 Flagged citations read-only list
- [ ] M4-MOB-04 Web handoff link
- [ ] M4-MOB-05 Student visibility-conditional section

## Acceptance criteria
- The light is understandable without colour (icon + text). VoiceOver reads "Integrity: red. Reasons: similarity 46 percent above red threshold 40."
