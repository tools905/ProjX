# Web Build (client)

Next.js App Router, TypeScript, Tailwind + `packages/ui` (shadcn-based, tokens from `docs/design/`), TanStack Query for server state, react-hook-form + zod (schemas from `packages/shared`), Supabase JS for auth + Realtime only, Playwright for e2e. Hosted on Vercel.

## Route map (Phase 1)
```
/login                                   SSO buttons (Google, Microsoft)
/not-enrolled                            signed in but no membership
/(app)/layout                            header: role switcher, notifications bell, profile
/admin                                   Programme dashboard (progress grid)
/admin/programme  /outcomes  /terms  /courses/[id]  /roster  /policies  /templates  /integrity  /reports  /audit  /system
/faculty                                 My courses
/faculty/courses/[courseId]              course overview, COs, CO-PO
/faculty/courses/[courseId]/assessments/new  → builder wizard
/faculty/assessments/[id]                overview tabs: Setup · Rubric · Viva · Teams · Tracker · Queue · Appeals · Reports
/faculty/assessments/[id]/queue/[scorecardId]  evidence card
/faculty/assessments/[id]/calibration
/student                                 My assessments
/student/assessments/[id]                brief
/student/assessments/[id]/team
/student/assessments/[id]/submit
/student/assessments/[id]/viva           (pre-check → room → done)
/student/assessments/[id]/results
/student/assessments/[id]/appeal
/notifications  /settings/notifications
/receipts/[code]                         public verify page (no PII)
```

## Shared patterns
- `apiClient` (fetch wrapper) with the auth header, `X-Active-Role` and typed errors. A query key factory per resource.
- Every page has `loading.tsx` (skeletons), `error.tsx` (retry and support code = request_id), empty states with a single next action, and a `<Forbidden/>` component.
- `<Can action scope>` wrapper uses the shared permission matrix to hide or disable controls. The server is still the authority.
- Forms: zod resolver, inline errors, an unsaved-changes guard, optimistic save with rollback.
- Long jobs: `useJob(jobId)` polls every 2 seconds or listens on Realtime, and shows a progress bar.
- Tables: TanStack Table, server pagination, URL-synced filters.
- Mobile browsers: every student page responsive down to 360px (the native app is the main mobile route, but browser fallback must work).

One file per milestone: M0 to M8.
