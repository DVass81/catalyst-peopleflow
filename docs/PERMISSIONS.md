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
| `knowledge:manage` | Yes | Yes | No | No |
| `knowledge:publish` | Yes | Yes | No | No |
| `automation:manage` | Yes | Yes | No | No |
| `automation:approve` | Yes | Yes | No | No |
| `recruiting:read` | Yes | Yes | Scoped recruiter | Scoped audit |
| `recruiting:manage` | Yes | Yes | Recruiter | No |
| `recruiting:analyze` | Yes | Yes | Recruiter | No |
| `recruiting:review` | Yes | Yes | Recruiter | No |
| `recruiting:approve` | Yes | Yes | Hiring authority only | No |
| `recruiting:integrations` | Yes | Integration admin | No | No |
| Employee concierge | No | Employee self only | Employee self only | No |

Employee portal access is linked to one employee record and never inherits HR visibility from an organization membership. Department and employee scopes must be added to the authorization context before department assignees are enabled in production. A permission key alone must never expand record visibility.

Recruiting permissions never authorize access to employee concierge transcripts. `recruiting:approve` does not bypass `employees:write` or `workflows:launch`; all three are required to execute a hiring handoff.
