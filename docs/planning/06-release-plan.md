# 06 · Release plan (Phase 1)

## Environments
| Env | Web | API/worker | DB/Storage | Mobile | Data |
|---|---|---|---|---|---|
| local | next dev | nest/worker local | Supabase CLI | Expo Go / dev client | seed |
| preview | Vercel preview per PR | Render preview | Supabase branch | EAS update channel `preview` | seed |
| staging | Vercel | Render | Supabase free project | EAS `staging` (internal) | dummy |
| production | Vercel Pro | Render paid | Supabase Pro | App Store / Play | real (after DPA) |

## Release stages
1. **Phase 1 demo (Day 7–8):** staging, dummy data, walkthrough of the full cycle with the client.
2. **Go-live track:** SSO, LMS link, security test, AI tuning on sample data, paid plans.
3. **Pilot:** one weekend batch (~150 submissions), one programme, 2–3 faculty. Faculty approve every grade; daily triage.
4. **General availability:** after pilot review.

## Go-live checklist
- [ ] Paid plans: Vercel Pro, Render, Supabase Pro, Gemini paid tier (no training on data), LiveKit paid
- [ ] University SSO configured and tested per role
- [ ] LMS export format confirmed with the university
- [ ] Security test done, S1/S2 fixed; RLS and RBAC tests green
- [ ] Encryption at rest + TLS verified; secrets in provider vaults
- [ ] Data retention + DPDP consent text approved by the university
- [ ] Backups (Supabase PITR) and restore drill
- [ ] Monitoring: Sentry (web, api, mobile), uptime checks, job failure alerts
- [ ] AI calibration ≥ agreed agreement with faculty on sample set
- [ ] Support contact and incident runbook
- [ ] Email domain (SPF/DKIM) for notifications

## Mobile (Expo / EAS)
- Builds: `eas build` profiles `development`, `preview`, `production`.
- OTA: `eas update` for JS-only fixes on `preview`/`staging`/`production` channels; native changes (LiveKit, mic permissions) need a new build.
- Pilot: TestFlight (iOS) and Play internal testing track.
- Store submission: `eas submit`; prepare privacy labels (microphone, audio recording, files), mic usage strings, reviewer demo account, screenshots. Allow 1–3 days for review.
- Versioning: semver in app.json; build number auto-incremented by EAS.

## Rollback
Web: Vercel instant rollback. API: Render previous deploy. DB: forward-only migrations, reversible where possible; PITR for disasters. Mobile: republish previous EAS update.
