# Permission matrix

The seed environment grants a development wildcard only outside production. Production roles use explicit keys.

| Capability | Owner | HR admin | Department assignee | Auditor |
|---|---:|---:|---:|---:|
| `workspace:read` | Yes | Yes | Yes | Yes |
| `employees:read` | Yes | Yes | Scoped | Yes |
| `employees:write` | Yes | Yes | No | No |
| `templates:read` | Yes | Yes | Yes | Yes |
| `workflows:launch` | Yes | Yes | No | No |
| `tasks:complete` | Yes | Yes | Assigned only | No |
| `tasks:skip_required` | Yes | Yes | No | No |
| `audit:read` | Yes | Yes | Scoped | Yes |

Department and employee scopes must be added to the authorization context before department assignees are enabled in production. A permission key alone must never expand record visibility.

