# M8 Web: Hardening & Pilot

## Tasks
- [ ] M8-WEB-01 Accessibility audit (axe on every route in CI + manual screen reader pass on student submit, viva and results; faculty evidence card)
- [ ] M8-WEB-02 Performance: route-level code splitting (PDF viewer, LiveKit, charts lazy), images optimised, LCP < 2.5s on 4G for student pages, bundle budget check in CI
- [ ] M8-WEB-03 Security headers: CSP (allow Supabase, LiveKit, Sentry only), HSTS, frame-ancestors none, no tokens in localStorage (cookie session)
- [ ] M8-WEB-04 Error boundaries reviewed. Every failure shows a request_id. Sentry release tags + source maps
- [ ] M8-WEB-05 Browser support matrix tested (latest 2 versions of Chrome, Edge, Firefox, Safari; Android Chrome; iOS Safari fallback)
- [ ] M8-WEB-06 Responsive pass at 360/768/1024/1440 for all student pages + faculty queue on tablet
- [ ] M8-WEB-07 Empty/edge content: long names, 30-criterion rubrics, 10-member teams, RTL-safe layout
- [ ] M8-WEB-08 Admin `/admin/system` page: worker heartbeat, queue depths, dead-letter list with retry, viva minutes and email quota meters
- [ ] M8-WEB-09 In-app help: tooltips on the integrity lights and authorship % explaining what they are and are not. Student FAQ page about the viva
- [ ] M8-WEB-10 Pilot feedback widget (thumbs + comment per page, stored to `feedback` table)
- [ ] M8-WEB-11 Full e2e regression suite: admin setup → faculty build → 3 students submit + viva (stub) → grade → publish → appeal → report

## Exit criteria
- The e2e regression suite is green on staging. Axe shows zero serious or critical issues.
- Pilot faculty complete grading for a 30-submission seed batch without engineering help.
