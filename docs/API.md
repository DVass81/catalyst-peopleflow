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
- `GET /api/v1/templates`
- `POST /api/v1/workflow-instances`
- `PATCH /api/v1/tasks/{id}`
- `GET /api/v1/audit-events`

Workflow launch requires `Idempotency-Key`. Reusing a key with the same request returns the original resource. Reusing it with different input is rejected. Mutable tasks require `expectedVersion` to prevent lost updates.

Cursor pagination and signed webhooks are reserved for the broader commercial MVP and are not represented as complete in this vertical slice.

