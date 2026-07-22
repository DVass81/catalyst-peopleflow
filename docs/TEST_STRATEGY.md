# Test strategy

- Domain unit tests cover applicable conditions, dependency blocking, cycle detection, task completion, concurrency, readiness, optional tasks, and start-date recalculation.
- Prisma schema validation checks model and relationship correctness without requiring a live database.
- API tests must run against PostgreSQL with RLS enabled before production release.
- Required isolation scenarios include direct IDs, relationships, lists, search, reports, audit records, background jobs, and exports.
- Browser smoke tests verify the accessible application shell and setup failure state.
- Streamlit validation includes Python compilation, fixture parsing, and an interactive synthetic walkthrough.

CI runs dependency installation, Prisma generation/validation, strict type checking, unit tests, production build, Python checks, and secret scanning.

