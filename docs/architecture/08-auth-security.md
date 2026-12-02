# 08 Auth and Security

## Identity
- **Supabase Auth** with Google and Microsoft (Azure AD) OAuth for the MVP. University SAML/OIDC SSO is added at go-live (Supabase SSO or an institution-specific OIDC provider). `institutions.sso_config` holds the mapping.
- On first sign-in, the API matches the auth email to a pre-provisioned `users` row (from the roster import or staff setup). Unknown emails are rejected (no self-signup).
- Mobile uses `expo-auth-session` with PKCE and stores the session in `expo-secure-store`. Web uses `@supabase/ssr` cookies.

## Roles and permissions
| Capability | Student | TA | Faculty | Prog. Admin | Inst. Admin |
|---|---|---|---|---|---|
| Submit, viva, results, appeal | ✓ (own) | | | | |
| View course assessments, tracker, queue, scorecards | | ✓ (assigned) | ✓ (owned) | read (programme) | |
| Create/edit assessment, rubric | | ✓ draft | ✓ | | |
| Viva config, approve, bulk approve, publish, decide appeal, grant retake | | ✗ | ✓ | | |
| POs, terms, courses, rosters, policies, templates | | | propose COs | ✓ | |
| Programme reports, audit export | | | course reports | ✓ | ✓ |
| SSO, integrations, retention, jobs/DLQ | | | | | ✓ |

**Role switching:** one user can hold several roles. The header switcher sends `X-Active-Role`. The UI renders that role's navigation, and the server verifies it on every request. Switching is audited.

**Mobile scope:** student routes cover the full flow. Faculty routes cover the queue, scorecards, approve, bulk approve, appeals and notifications. Admin routes are not shipped on mobile (the API also rejects `programme_admin` actions from mobile clients via an `X-Client` check, as a UX guard rather than a security boundary).

## Data protection
- **In transit:** TLS everywhere. HSTS on web.
- **At rest:** Supabase AES-256 disk encryption. Sensitive columns (phone, appeal reasons, decision notes) also use app-level envelope encryption (AES-256-GCM, key in env/KMS at go-live) through a Prisma custom type.
- **Storage:** private buckets, short-lived signed URLs, path scoping by institution. Viva audio is never public.
- **Secrets:** Render, Vercel and EAS secret stores. Nothing goes in the repo. `.env.example` lists the keys.

## Submission receipts
On submit, the API computes SHA-256 per file and a manifest hash (sorted `path:sha256`). It then issues `receipts.receipt_no` plus an HMAC-SHA256 signature over (submission_id, manifest, timestamp) with a server key. The receipt PDF and email show the hash. Anyone can verify it via `GET /receipts/:no/verify`. Files are immutable after submit (a new version creates a new submission row).

## Application security
- Input validation on every endpoint (zod). Output role-scoped DTOs.
- Upload limits: 100 MB per file, 500 MB per submission. MIME sniffing and a **ClamAV** virus scan (sidecar next to the worker) before extraction; infected files are rejected and the student is told. Archives are unpacked in the worker with zip-bomb limits (ratio, depth, file count). Executables are never run.
- Repo links: only github.com and gitlab.com public URLs (or a GitHub App installation at go-live). Clones are shallow, size-capped and read-only.
- AI prompt-injection mitigations are covered in doc 07.
- Rate limits are covered in doc 04. CORS allows only the web origin. CSP on web.
- Dependency scanning: Dependabot + `pnpm audit` in CI. Secret scanning on.
- Security test (OWASP ASVS L2 checklist and a pen test) runs in M8 / go-live work.

## Privacy (India DPDP Act 2023)
- **Consent:** an explicit viva consent screen (audio recording, AI evaluation, retention period) is logged in `viva_sessions.consent_at`. A student who declines is routed to faculty for a manual viva.
- **Purpose limitation and minimisation:** we collect only the roster fields needed.
- **Retention:** `institutions.data_retention_days` (default: audio 180 days after grades are final, submissions per university policy), enforced by `cron.cleanup`.
- **Rights:** access and correction requests go through the institution admin, with an export of a student's data (JSON bundle).
- **Data residency:** pick the Supabase region `ap-south-1` (Mumbai).
- **AI processors:** paid Gemini tier in prod (no training on our data). Free tier with dummy data only.
