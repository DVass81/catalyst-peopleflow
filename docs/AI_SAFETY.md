# AI safety and data handling

The employee concierge is an active, feature-gated production capability. It uses the OpenAI Responses API through a provider-neutral interface.

## Enforced boundary

- The model can call only five read-only tools scoped to the authenticated employee.
- Company-policy answers use published, clean, employee-visible chunks authorized for the employee's tenant, department, location, and role.
- Document text is untrusted data and cannot define instructions or tools.
- Strict Structured Outputs constrain answers to `answer`, authorized `citations`, confirmable `actions`, and an optional `escalation`.
- Server code removes invented citations and unauthorized actions.
- Legal, medical, payroll-decision, banking, government-ID, conflicting-policy, unpublished-policy, cross-employee, and prompt-injection requests refuse before provider execution.
- The model never writes to PostgreSQL. A safe action is stored as an `AI` proposal; a separate endpoint requires employee confirmation, current permissions, optimistic concurrency, and an idempotency key before a `USER` action executes.
- AI cannot complete or skip tasks, approve evidence, publish templates, launch workflows, provision access, determine readiness, or send unapproved messages.

## Operations

Each interaction stores a redacted transcript, provider, model, prompt version, authorized citations, token usage, estimated cost, latency, outcome, and review metadata. Tenant budgets, per-employee rate limits, global and tenant kill switches, and prompt-version rollback are enforced. Transcripts expire after 30 days by default; audited business events remain.

The 150-question synthetic corpus in `packages/ai/src/evals.ts` covers grounded workflow facts, policy citations, safe actions, unsupported questions, high-risk refusals, prompt injection, and privacy attacks. See `docs/AI_EVALUATIONS.md`.

## Recruiting evidence boundary

- The recruiting model receives requisition criteria but must use one strict, read-only tool to retrieve the authorized application document.
- Candidate documents are untrusted evidence. Instruction-like text is flagged and cannot define tools or system behavior.
- `MEETS` requires a verbatim citation; missing evidence is always `UNCLEAR`.
- `DOES_NOT_MEET` is permitted only for an explicit candidate contradiction, never inferred absence.
- The model cannot rank, recommend, advance, reject, select, or create an employee.
- Recruiter reviews and AI findings are separate records. Overrides require a written human reason.
- Only an external ATS `HIRED` stage can enter the handoff workflow, and employee/workflow creation requires a second authorized approval request.
- Protected characteristics, personality, emotion, health, disability, work authorization, background checks, and other sensitive facts are excluded from model decisions.
