# Catalyst PeopleFlow

Catalyst PeopleFlow is an employee onboarding orchestration platform for coordinating HR, IT, safety, payroll, facilities, managers, and new employees.

> **Public demo safety:** This repository and its Streamlit pilot use synthetic data only. The recruiting workspace contains scripted candidate evidence and no résumé-upload control. Never enter real employee or candidate information, credentials, payroll data, medical information, government identifiers, or confidential company documents into the public pilot.

## Phase 2 production slice

The authenticated Next.js application now includes:

- employee-scoped Clerk invitation activation and a mobile `/employee` portal
- a grounded AI concierge using the OpenAI Responses API, strict function tools, and Structured Outputs
- published-policy retrieval with tenant, department, location, and employee-audience enforcement
- private PDF, DOCX, and text ingestion with signature checks, malware-scan gating, versioning, review, and publication
- explicit, idempotent confirmation for safe employee action proposals
- deterministic assignments, reminders, blocker escalations, daily summaries, retries, quiet hours, and dead letters
- tenant feature gates, AI budgets, global kill switches, redacted transcript retention, and prompt rollback metadata
- Trigger.dev schedules, Resend delivery, append-only audit history, and forced PostgreSQL RLS
- a 150-question synthetic AI evaluation corpus

The public Streamlit application remains synthetic and separate from every production data path.

## Recruiting intelligence slice

The authenticated application also includes:

- ATS-connected requisitions, qualification rubrics, candidates, and applications
- CSV and signed-webhook intake with Greenhouse and Lever normalization
- explainable résumé evidence matrices with verbatim citations and no automated ranking
- separate recruiter reviews and an approval-gated hire-to-onboarding handoff
- a recruiting command center, application funnel, evidence workspace, approval inbox, and integration health panel
- encrypted ATS credentials, forced tenant RLS, audit history, and 200 synthetic recruiting evaluation cases

Indeed and LinkedIn remain partner-gated. See [docs/RECRUITING_INTELLIGENCE.md](docs/RECRUITING_INTELLIGENCE.md).

## Phase 1 product pilot

The public pilot is an interactive product story, not a static dashboard. It includes:

- a decision-ready Day One command center
- explainable employee readiness dossiers
- a priority and dependency-aware task cockpit
- deterministic prerequisite unlocking and audit events
- a preview-first synthetic workflow launch center
- a versioned workflow studio with publish validation
- a trust center covering security posture, audit evidence, and integration boundaries

All mutations are session-only and can be restored with **Reset synthetic demo**.

## Repository

- `apps/pilot-streamlit` — public, session-only product validation pilot
- `apps/web` — production Next.js vertical slice
- `packages/ai` — provider abstraction, grounding, safety controls, and evaluations
- `packages/automation` — deterministic automation rules and approved message rendering
- `packages/domain` — deterministic workflow and readiness rules
- `packages/recruiting` — ATS normalization, evidence rules, and recruiting evaluations
- `packages/database` — PostgreSQL/Prisma schema and tenant isolation
- `fixtures` — synthetic manufacturing and recruiting scenarios shared across surfaces
- `docs` — architecture, security, permissions, deployment, and testing

## Run the Streamlit pilot

Use Python 3.12 for compatibility with Streamlit Community Cloud.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r apps/pilot-streamlit/requirements.txt
streamlit run apps/pilot-streamlit/streamlit_app.py
```

Run the pilot behavior and interaction checks:

```powershell
Set-Location apps/pilot-streamlit
py -3.12 -m unittest test_demo_domain.py test_streamlit_app.py -v
```

## Run the production web application

```powershell
Copy-Item .env.example .env.local
npm.cmd install
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run db:seed
npm.cmd run dev
```

The production application fails closed when an enabled capability lacks Clerk, PostgreSQL, AI, private-storage, scanning, or email configuration. Development-only identity and scanning modes cannot be enabled in production.

See [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
