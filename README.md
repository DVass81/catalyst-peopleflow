# Catalyst PeopleFlow

Catalyst PeopleFlow is an employee onboarding orchestration platform for coordinating HR, IT, safety, payroll, facilities, managers, and new employees.

> **Public demo safety:** This repository and its Streamlit pilot use synthetic data only. Never enter real employee information, credentials, payroll data, medical information, government identifiers, or confidential company documents into the public pilot.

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
- `packages/domain` — deterministic workflow and readiness rules
- `packages/database` — PostgreSQL/Prisma schema and tenant isolation
- `fixtures` — synthetic manufacturing scenarios shared across surfaces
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
npm.cmd run dev
```

The production application fails closed when Clerk or PostgreSQL configuration is absent. Development-only demo identity requires `CATALYST_DEMO_MODE=true` and cannot be enabled in production.

See [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
