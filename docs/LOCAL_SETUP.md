# Local setup

## Streamlit pilot

Install Python 3.12, create a virtual environment, install `apps/pilot-streamlit/requirements.txt`, then run:

```powershell
streamlit run apps/pilot-streamlit/streamlit_app.py
```

The pilot is session-only and synthetic. Do not enter real employee data.

## Production web vertical slice

1. Install Node.js 22 or newer and PostgreSQL 16 or newer.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL`.
3. Run `npm.cmd install` and `npm.cmd run db:generate`.
4. Create the foundation migration with `npm.cmd run db:migrate`.
5. Apply `packages/database/prisma/rls.sql` using the database migration role.
6. Run `npm.cmd run seed --workspace @catalyst/database` for synthetic local data.
7. Set `CATALYST_DEMO_MODE=true` only for local development, then run `npm.cmd run dev`.

For production, configure Clerk keys and organization provisioning and leave demo mode false. Never use the seed identity or synthetic development bypass in production.

