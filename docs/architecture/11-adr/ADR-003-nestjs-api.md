# ADR-003: NestJS for API and worker

**Context.** The domain has many modules (about 20) with role- and scope-based authorisation, auditing, validation and a separate worker that shares services.

**Decision.** **NestJS** (Express adapter) for `server`, and a NestJS standalone application context for `server/src/worker`.

**Consequences.**
- Modules, guards, interceptors and DI fit RBAC, the audit log and testability. The worker reuses providers (db, ai, storage).
- Heavier boot than Fastify/Express, which adds a little to Render cold starts (acceptable).
- Conventions are enforced by structure, which helps AI-assisted and multi-developer work.
