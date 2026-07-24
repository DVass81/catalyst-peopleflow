# API conventions

All endpoints are tenant-scoped and require an authenticated organization membership.

Successful responses use `{ "data": ... }`. Errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Review the highlighted input.",
    "requestId": "uuid",
    "fields": {}
  }
}
```

Implemented resources:

- `GET /api/v1/workspace`
- `GET|POST /api/v1/employees`
- `POST /api/v1/employees/{id}/portal-invitation`
- `GET /api/v1/templates`
- `POST /api/v1/workflow-instances`
- `POST /api/v1/workflow-instances/{id}/start-date/preview`
- `POST /api/v1/workflow-instances/{id}/start-date/confirm`
- `PATCH /api/v1/tasks/{id}`
- `GET /api/v1/audit-events`
- `GET /api/v1/employee/portal`
- `GET /api/v1/employee/tasks`
- `POST /api/v1/employee/tasks/{id}/start`
- `POST /api/v1/employee/help-requests`
- `POST /api/v1/employee/reassignment-requests`
- `POST /api/v1/employee/concierge/responses`
- `POST /api/v1/employee/concierge/actions/{id}/confirm`
- `GET|POST /api/v1/knowledge-documents`
- `POST /api/v1/knowledge-documents/{id}/publish`
- `GET|POST /api/v1/automation-rules`
- `POST /api/v1/automation-rules/{id}/preview`
- `GET|POST /api/v1/notification-templates`
- `POST /api/v1/notification-templates/{id}/approve`
- `GET|PATCH /api/v1/organization/features`
- `POST /api/webhooks/clerk`
- `GET /api/v1/recruiting/workspace`
- `POST /api/v1/recruiting/requisitions`
- `POST /api/v1/recruiting/requisitions/draft`
- `POST /api/v1/recruiting/applications/import`
- `POST /api/v1/recruiting/imports/csv?requisitionId={id}`
- `POST /api/v1/recruiting/applications/{id}/evidence`
- `POST /api/v1/recruiting/applications/{id}/interview-plan`
- `POST /api/v1/recruiting/interview-plans/{id}/approve`
- `POST /api/v1/recruiting/findings/{id}/review`
- `POST /api/v1/recruiting/connections`
- `POST /api/v1/recruiting/connections/{id}/test`
- `POST /api/v1/recruiting/applications/{id}/handoff`
- `POST /api/v1/recruiting/approvals/{id}/decision`
- `GET /api/v1/recruiting/governance/report`
- `POST /api/webhooks/recruiting/{tenantId}/{connectionId}`

Workflow launch, start-date confirmation, employee task start, help/reassignment submission, AI action confirmation, recruiting imports, evidence analysis, and hiring handoff preview require `Idempotency-Key`. Reusing a key with the same request returns the original resource; changed input is rejected. Mutable tasks, start-date changes, and recruiting approvals require `expectedVersion`.

Knowledge upload uses multipart form data and accepts only PDF, DOCX, and text. Publication is a separate permissioned action. The Clerk webhook is signature-verified before employee access activation.

Recruiting CSV uses `text/csv` and requires `externalCandidateId`, `externalApplicationId`, `displayName`, and `stage`. Recruiting webhooks require `X-Catalyst-Signature: sha256={hmac}`. AI evidence output never changes application stage.
