# Recruiting intelligence

PeopleFlow is an ATS-connected evidence and orchestration layer, not an applicant tracking system. Greenhouse, Lever, CSV, generic webhooks, and later approved job-board integrations remain the source of candidate stage and disposition.

## Implemented vertical slice

- Tenant-scoped requisitions and individually reviewable qualification criteria
- Candidate and application imports with source identifiers and deduplication
- HMAC-verified generic webhooks and validated CSV ingestion
- Greenhouse and Lever payload normalization plus encrypted API credentials and live connection tests
- Candidate-document segmentation and prompt-injection warnings
- OpenAI Responses analysis through one strict, read-only evidence tool
- Structured findings limited to `MEETS`, `DOES_NOT_MEET`, or `UNCLEAR`
- Verbatim candidate-document citations for every `MEETS` finding
- Separate recruiter confirmation, override, and additional-information records
- Structured interview-kit proposals with criterion-linked questions, anchored scorecards, and explicit recruiter approval
- Approval-gated `HIRED` application handoff into employee onboarding
- Integration health, funnel, evidence, approval, and audit interfaces
- A generated 200-case synthetic evaluation corpus across eight roles

Indeed and LinkedIn connections are schema-supported but cannot become active merely by entering credentials. Their partner approval and certified adapter requirements remain hard product gates.

## Decision boundary

AI may extract and explain job-related evidence. It may not rank, recommend, advance, reject, or select candidates. Missing evidence is `UNCLEAR`, not a negative finding. An ATS-provided `REJECTED` stage may be synchronized as an external fact, but PeopleFlow never creates that disposition from AI output.

The model cannot query PostgreSQL. The service loads one authorized application, and the model must call `get_candidate_evidence_context`. The tool rejects any different application identifier. Final output is schema constrained and revalidated against the exact criteria and authorized document segments before persistence.

## Data handling

- Candidate records remain separate from employee records until an approved handoff executes.
- Raw email addresses are not stored by the implemented import path; normalized email hashes support safe deduplication.
- ATS credentials use AES-256-GCM with `RECRUITING_CREDENTIALS_ENCRYPTION_KEY`.
- Candidate documents require private-object ingestion before real-provider rollout. Synthetic text uses `candidate://` or `synthetic://` storage references and must never contain real data.
- Candidate retention defaults to one year in this slice and requires tenant/legal configuration before production.
- Every import, analysis, review, connection test, handoff proposal, approval, and execution is audited.

## Release gates

1. Apply the recruiting migration and verify forced RLS under the non-owner runtime role.
2. Configure Clerk permissions and the two tenant feature flags.
3. Configure OpenAI, credential encryption, and the recruiting webhook secret.
4. Run the 200-case corpus against the approved model and prompt.
5. Complete legal review of selection criteria, notices, retention, candidate rights, and jurisdiction-specific automated-employment-tool requirements.
6. Pilot only with synthetic data, then internal recruiters, before processing applicants.
