# Local setup

## Streamlit pilot

Install Python 3.12, create a virtual environment, install `apps/pilot-streamlit/requirements.txt`, then run:

```powershell
streamlit run apps/pilot-streamlit/streamlit_app.py
```

The pilot is session-only and synthetic. Do not enter real employee data.

## Production web application

1. Install Node.js 22 or newer and PostgreSQL 16 or newer.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL`.
3. Run `npm.cmd install` and `npm.cmd run db:generate`.
4. Apply the checked-in foundation migration with `npm.cmd run db:migrate:deploy`.
5. Run `npm.cmd run db:seed` for synthetic local data.
6. Set `CATALYST_DEMO_MODE=true`, `CATALYST_AI_PROVIDER=deterministic`, and `CATALYST_DEMO_DOCUMENT_SCANNER=true` only for local development.
7. Leave `OPENAI_API_KEY` empty to exercise the conservative recruiting fallback, or configure it to test schema-constrained evidence extraction.
8. Set `RECRUITING_CREDENTIALS_ENCRYPTION_KEY` to a base64-encoded 32-byte key before entering Greenhouse or Lever credentials. Set `CATALYST_RECRUITING_WEBHOOK_SECRET` before testing signed webhooks.
9. Run `npm.cmd run dev`. Run Trigger.dev separately with `npm.cmd run trigger:dev` when validating scheduled jobs.

For production, configure every variable documented in `.env.example`, create a signature-verified Clerk webhook for `/api/webhooks/clerk`, and leave both demo switches false. Never use the seed identity, deterministic AI provider, or development scanner in production.
