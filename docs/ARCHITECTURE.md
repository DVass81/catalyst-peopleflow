# Architecture

Catalyst PeopleFlow is a modular Next.js application backed by PostgreSQL. The public Streamlit pilot is an isolated synthetic-data validation surface and is never a production data path.

```mermaid
flowchart LR
  Users --> Web[Next.js web and REST API]
  Web --> Clerk[Clerk Organizations]
  Web --> Domain[Workflow domain]
  Web --> DB[(PostgreSQL and RLS)]
  Domain --> DB
  Pilot[Streamlit pilot] --> Fixtures[Synthetic fixtures]
```

## Boundaries

- `domain` owns deterministic workflow conditions, dependencies, completion, readiness, and date recalculation.
- `database` owns persistence and transaction-scoped tenant context.
- `web` owns HTTP validation, authorization, orchestration, and presentation.
- Future AI and integration adapters must translate provider behavior into internal commands and events.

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

