# Phase 2 release runbook

1. Deploy migrations using a privileged migration identity.
2. Verify the application identity is non-owner, lacks `BYPASSRLS`, and passes `tests/database/tenant-isolation.sql`.
3. Configure Clerk invitations and the signature-verified acceptance webhook.
4. Configure private object storage and a fail-closed malware scanner.
5. Configure OpenAI, the pseudonymous safety-identifier secret, token cost rates, and the global AI kill switch.
6. Configure Trigger.dev, Resend, the automation kill switch, and an approved sender domain.
7. Upload synthetic policy files, review extracted text and audiences, then publish.
8. Run unit/build checks, the 150-case live-provider evaluation, authenticated employee-isolation journeys, accessibility checks, and notification retry tests.
9. Enable `concierge` for synthetic testers only.
10. Expand to internal HR, then a small employee cohort. Enable `safe-actions` only after confirmation/idempotency review; enable `operations-autopilot` only after delivery and dead-letter observation.

Rollback each capability independently by disabling its tenant feature flag. Use `CATALYST_AI_DISABLED=true` or `CATALYST_AUTOMATION_DISABLED=true` for a global emergency stop. Roll back a prompt by deploying the last approved prompt version; interaction records identify the active version.
