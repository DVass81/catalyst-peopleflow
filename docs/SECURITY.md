# Security and privacy

This repository implements security foundations; it does not claim SOC 2, GDPR, CCPA, or employment-law compliance.

## Implemented controls

- Clerk organization session boundary
- Internal membership and granular permission resolution
- Transaction-scoped PostgreSQL tenant context and RLS policy script
- Cross-tenant filters on every vertical-slice query
- Zod validation at HTTP boundaries
- Idempotent workflow launch and optimistic task concurrency
- Append-only audit trigger
- CSP and defensive HTTP headers
- Safe API errors with request IDs
- Development identity disabled in production
- Public pilot warning and synthetic fixtures
- Secret and generated-file exclusions

## Production requirements

- Use a non-owner PostgreSQL application role without `BYPASSRLS`.
- Run cross-tenant integration tests against the deployed database role.
- Configure Clerk MFA/SSO policies and webhook-backed provisioning.
- Add rate limiting at Vercel or a trusted gateway.
- Store secrets only in managed secret stores.
- Complete backup restoration and incident-response exercises.
- Complete an independent penetration test before accepting real employee data.
- Obtain legal review for privacy notices, retention, employee rights, acknowledgments, and AI disclosures.

The vertical slice intentionally does not implement document upload, OAuth token storage, or policy RAG. Those surfaces require quarantine scanning, encryption keys, signed URLs, prompt-injection controls, and additional permission tests before release.

