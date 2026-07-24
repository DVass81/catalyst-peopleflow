# Architecture

Catalyst PeopleFlow is a modular Next.js application backed by PostgreSQL. The public Streamlit pilot is an isolated synthetic-data validation surface and is never a production data path.

```mermaid
flowchart LR
  Users --> Web[Next.js web and REST API]
  Employees --> Portal[Employee portal]
  Portal --> Web
  Web --> Clerk[Clerk Organizations]
  Web --> Domain[Workflow domain]
  Web --> DB[(PostgreSQL and RLS)]
  Web --> AI[OpenAI Responses adapter]
  ATS[External ATS] --> Intake[Recruiting adapter boundary]
  Intake --> Web
  Web --> Storage[Private S3-compatible storage]
  Storage --> Scan[Malware scanner]
  Jobs[Trigger.dev jobs] --> DB
  Jobs --> Email[Resend]
  Domain --> DB
  Pilot[Streamlit pilot] --> Fixtures[Synthetic fixtures]
```

## Boundaries

- `domain` owns deterministic workflow conditions, dependencies, completion, readiness, and date recalculation.
- `ai` owns provider contracts, response schemas, evidence validation, deterministic refusals, and evaluation cases.
- `automation` owns deterministic matching, deduplication keys, retry delays, and approved-template rendering.
- `recruiting` owns provider-neutral application contracts, ATS normalization, candidate-document safety, evidence validation, and the 200-case evaluation corpus.
- `database` owns persistence and transaction-scoped tenant context.
- `web` owns HTTP validation, authorization, orchestration, and presentation.
- Provider adapters translate external behavior into controlled internal tools and audited proposals.

## Tenant isolation

Tenant-owned tables carry `tenantId`. API requests resolve Clerk organization membership to an internal tenant, establish `app.current_tenant_id` within a transaction, and execute through PostgreSQL RLS. Service-layer permission checks remain mandatory defense in depth. The production database application role must not have `BYPASSRLS` or table-owner privileges.

## Workflow invariants

- Published template versions are immutable.
- Conditions are evaluated at launch.
- Launch is atomic and idempotent.
- Dependencies must be acyclic.
- Completed task dates and evidence are historical facts.
- Start-date changes require preview and confirmation.
- Required incomplete blockers override the readiness percentage.
- Audit records are append-only.

## AI and automation invariants

- AI reads through employee-scoped tools and never writes directly.
- Policy retrieval requires clean, reviewed, published, audience-authorized document versions.
- Consequential AI proposals require explicit confirmation in a separate request.
- Readiness, authorization, date movement, assignment matching, reminder deduplication, and retry state are deterministic.
- Only approved template versions send automatically.
- Job effects are attributed to `SYSTEM`, proposals to `AI`, and confirmed employee actions to `USER`.
- Candidate evidence remains separate from employee records, and AI output cannot change application stage.
- A source ATS `HIRED` event produces only a handoff proposal; a separate human approval creates the employee and launches the immutable workflow.
