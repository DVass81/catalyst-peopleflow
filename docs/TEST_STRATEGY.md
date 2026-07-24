# Test strategy

- Domain unit tests cover applicable conditions, dependency blocking, cycle detection, task completion, concurrency, readiness, optional tasks, and start-date recalculation.
- Prisma schema validation checks model and relationship correctness.
- CI deploys the real migration to PostgreSQL, seeds through tenant context, switches to a non-owner role, and proves tenant reads/writes and audit immutability.
- Required isolation scenarios include direct IDs, relationships, lists, search, reports, audit records, background jobs, and exports.
- Browser smoke tests verify the accessible application shell and setup failure state.
- Streamlit validation includes Python compilation, fixture parsing, and an interactive synthetic walkthrough.
- AI unit tests verify redaction, deterministic high-risk classification, policy ranking, citation allowlisting, strict response parsing, safety identifiers, and invalid-provider output.
- The 150-question synthetic corpus spans workflow facts, policy grounding, safe actions, unsupported questions, high-risk topics, prompt injection, and cross-employee access.
- Automation tests cover dedupe keys, terminal-task cancellation semantics, blocker thresholds, bounded retries, and approved-template variables.
- Recruiting tests cover Greenhouse/Lever normalization, CSV parsing, prompt-injection warnings, exact citation validation, conservative fallback behavior, and a 200-case synthetic evidence corpus.
- The PostgreSQL isolation script verifies candidate and requisition records cannot cross tenant context.

CI runs dependency installation, Prisma generation/migrations, the live RLS script, strict type checking, unit tests, production build, Python checks, and dependency review. Production release additionally requires live-provider concierge and recruiting evaluation runs, authenticated browser journeys, accessibility checks, and managed-service smoke tests.
