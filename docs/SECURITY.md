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
- Employee-to-record access binding activated only by verified Clerk invitation webhooks
- Private policy storage, content-signature checks, mandatory malware scanning, and publication gates
- Tenant, department, location, role, and publication filters before policy retrieval
- Deterministic high-risk refusal and server-side citation/action allowlisting
- AI rate limits, token budgets, redacted transcript expiry, and global/tenant kill switches
- Explicit idempotent confirmation before safe employee actions
- Approved notification templates, quiet hours, retry limits, and dead-letter audit events
- Separate candidate and employee records with an approval-gated handoff
- HMAC-verified recruiting webhooks, source identifiers, and idempotent imports
- AES-256-GCM encryption for ATS credentials
- Exact candidate-document citation validation and prompt-injection warnings
- No AI-generated ranking, stage changes, rejection, selection, or employee creation

## Production requirements

- Use a non-owner PostgreSQL application role without `BYPASSRLS`.
- Run cross-tenant integration tests against the deployed database role.
- Configure Clerk MFA/SSO policies, invitation restrictions, and webhook-backed provisioning.
- Add distributed rate limiting at Vercel or a trusted gateway; the built-in per-employee concierge limit is database-backed but not a complete edge-abuse control.
- Store secrets only in managed secret stores.
- Complete backup restoration and incident-response exercises.
- Complete an independent penetration test before accepting real employee data.
- Obtain legal review for privacy notices, retention, employee rights, acknowledgments, and AI disclosures.
- Obtain employment-counsel review for recruiting criteria, validation, adverse-impact testing, automated-decision notices, candidate rights, and jurisdiction-specific bias-audit requirements.
- Route real candidate documents through private object storage, malware scanning, and extraction; the authenticated synthetic-text import is not a production résumé-upload boundary.

Microsoft OAuth token storage and live provider actions remain out of scope. No production policy or employee data may enter the public Streamlit pilot.
