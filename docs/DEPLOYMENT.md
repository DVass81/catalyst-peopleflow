# Deployment

## Streamlit Community Cloud

1. Publish the public repository after secret scanning.
2. Create a Community Cloud app using `apps/pilot-streamlit/streamlit_app.py`.
3. Do not add secrets or external data connections.
4. Confirm the synthetic-data warning, task completion, readiness recalculation, and reset action.

## Vercel preview

1. Configure `apps/web` as the application root while retaining monorepo workspace access.
2. Add Clerk and Neon variables in the Vercel environment; never commit them.
3. Use a migration role to run `npm.cmd run db:migrate:deploy`; the checked-in migration applies RLS and the immutable audit trigger.
4. Seed synthetic data only in development/preview.
5. Configure Clerk invitation webhooks, OpenAI, private object storage, malware scanning, Trigger.dev, Resend, and independent global kill switches.
6. Use a non-owner runtime PostgreSQL role without `BYPASSRLS`.
7. Verify auth, employee isolation, RLS, policy audiences, action confirmation, security headers, job retry/dead-letter behavior, monitoring, and rollback before enabling external access.

Release in three feature gates: `concierge`, then `safe-actions`, then `operations-autopilot`. Start with synthetic data, then internal HR, then a small authenticated employee cohort. Production is blocked until managed services are provisioned, the live RLS suite and AI evaluations pass, and legal/security release gates are approved.
