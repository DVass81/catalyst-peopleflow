# Known limitations

- The public Streamlit pilot is session-only, unauthenticated, and synthetic.
- Clerk, Neon, Vercel, Streamlit Community Cloud, email, jobs, storage, and Microsoft Graph require external account provisioning.
- Phase 2 implements employee self-service, policy files, AI execution, Clerk invitation webhooks, and email automation, but still requires managed service configuration before any production use.
- Policy files are private and used for retrieval; employee file download and attachment evidence flows are not yet implemented.
- The concierge emits an immediate SSE progress event followed by one validated structured response. Token-by-token answer streaming and the P95 latency target require measurement and validation in the protected preview.
- AI evaluation cases and the scoring harness are checked in; live-provider scoring must run in the release environment with an approved cost budget.
- Operations jobs are implemented for Trigger.dev, but Teams and Microsoft 365 actions remain later adapters.
- Employee acknowledgments, approval evidence files, subscription billing, and full commercial reports remain outside this phase.
- Recruiting supports CSV, signed generic webhooks, Greenhouse/Lever normalization, encrypted credentials, and health checks. Scheduled provider polling and certified Indeed/LinkedIn adapters require customer credentials and external partner approval.
- The current recruiting document intake accepts synthetic extracted text through authenticated imports. Real résumés must be routed through private object storage, malware scanning, and extraction before a production candidate cohort is enabled.
- Recruiting fairness metrics have schema and audit foundations, but demographic-data collection, bias-audit methodology, candidate notices, and jurisdictional reporting require legal approval before activation.
- Department-level record scopes need completion before non-admin production users are enabled.
- CI verifies RLS with a non-owner PostgreSQL role, but the same suite must pass against the final managed runtime role.
- The July 23 lockfile audit reports 22 transitive findings (7 high): PostCSS and Sharp through Next.js 15.5.21, plus WebSocket/Cookie and OpenTelemetry findings through Trigger.dev 4.5.7. Both are the newest releases tested here, and npm's forced remedy proposes breaking downgrades. Production remains blocked until upstream-compatible fixes are available or the affected paths are isolated, independently remediated, and fully retested.
- Billing, retention configuration, export/deletion workflows, and formal compliance controls remain later milestones.
