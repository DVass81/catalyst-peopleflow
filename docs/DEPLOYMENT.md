# Deployment

## Streamlit Community Cloud

1. Publish the public repository after secret scanning.
2. Create a Community Cloud app using `apps/pilot-streamlit/streamlit_app.py`.
3. Do not add secrets or external data connections.
4. Confirm the synthetic-data warning, task completion, readiness recalculation, and reset action.

## Vercel preview

1. Configure `apps/web` as the application root while retaining monorepo workspace access.
2. Add Clerk and Neon variables in the Vercel environment; never commit them.
3. Use a migration role to apply Prisma migrations and `rls.sql` separately from the runtime role.
4. Seed synthetic data only in development/preview.
5. Verify auth, organization membership, RLS, security headers, error monitoring, and rollback before enabling external access.

Production is blocked until managed services are provisioned, the RLS integration suite passes, and legal/security release gates are approved.

