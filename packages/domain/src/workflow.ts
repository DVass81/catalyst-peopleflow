export type TemplateState = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type WorkflowState = "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";
export type TaskState =
  | "BLOCKED"
  | "READY"
  | "IN_PROGRESS"
  | "PENDING_APPROVAL"
  | "COMPLETED"
  | "SKIPPED"
  | "CANCELLED";

export type EmployeeAttribute =
  | "department"
  | "location"
  | "employmentType"
  | "workArrangement"
  | "position";

export interface EmployeeSnapshot {
  id: string;
  tenantId: string;
  name: string;
  startDate: string;
  department: string;
  location: string;
  employmentType: string;
  workArrangement: string;
  position: string;
}

export interface EqualityCondition {
  field: EmployeeAttribute;
  operator: "EQUALS" | "NOT_EQUALS";
  value: string;
}

export interface TaskTemplateDefinition {
  id: string;
  title: string;
  stage: string;
  ownerRole: string;
  dueOffsetDays: number;
  required: boolean;
  blocking: boolean;
  employeeVisible?: boolean;
  dependencies: string[];
  condition?: EqualityCondition;
}

export interface PublishedTemplateVersion {
  id: string;
  tenantId: string;
  templateId: string;
  version: number;
  state: "PUBLISHED";
  tasks: TaskTemplateDefinition[];
}

export interface TaskInstance {
  id: string;
  templateTaskId: string;
  title: string;
  stage: string;
  ownerRole: string;
  dueDate: string;
  dueDateLocked: boolean;
  required: boolean;
  blocking: boolean;
  employeeVisible: boolean;
  dependencies: string[];
  state: TaskState;
  version: number;
  completedAt?: string;
  completionReason?: string;
}

export interface AuditEntry {
  event: string;
  actorId: string;
  entityId: string;
  occurredAt: string;
  detail: Record<string, unknown>;
}

export interface WorkflowInstance {
  id: string;
  tenantId: string;
  employeeId: string;
  templateVersionId: string;
  idempotencyKey: string;
  state: WorkflowState;
  startDateAnchor: string;
  tasks: TaskInstance[];
  audit: AuditEntry[];
}

export interface ReadinessResult {
  percentage: number;
  designation: "READY" | "IN_PROGRESS" | "BLOCKED";
  completedRequired: number;
  totalRequired: number;
  incompleteBlockers: string[];
}

export interface StartDateChange {
  taskId: string;
  title: string;
  from: string;
  to: string;
}

export class WorkflowRuleError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_TEMPLATE"
      | "DEPENDENCY_CYCLE"
      | "TASK_NOT_FOUND"
      | "TASK_NOT_ACTIONABLE"
      | "VERSION_CONFLICT"
      | "SKIP_NOT_AUTHORIZED",
  ) {
    super(message);
    this.name = "WorkflowRuleError";
  }
}

function parseIsoDate(value: string): Date {
  const result = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(result.valueOf())) {
    throw new WorkflowRuleError(`Invalid ISO date: ${value}`, "INVALID_TEMPLATE");
  }
  return result;
}

function addDays(value: string, offset: number): string {
  const date = parseIsoDate(value);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function employeeField(employee: EmployeeSnapshot, field: EmployeeAttribute): string {
  return employee[field];
}

export function conditionMatches(
  employee: EmployeeSnapshot,
  condition: EqualityCondition | undefined,
): boolean {
  if (!condition) return true;
  const equal = employeeField(employee, condition.field) === condition.value;
  return condition.operator === "EQUALS" ? equal : !equal;
}

export function validateTemplate(template: PublishedTemplateVersion): void {
  const ids = new Set(template.tasks.map((task) => task.id));
  if (ids.size !== template.tasks.length) {
    throw new WorkflowRuleError("Task template IDs must be unique", "INVALID_TEMPLATE");
  }
  for (const task of template.tasks) {
    if (!task.title.trim() || !task.ownerRole.trim()) {
      throw new WorkflowRuleError("Every task requires a title and owner role", "INVALID_TEMPLATE");
    }
    for (const dependency of task.dependencies) {
      if (!ids.has(dependency) || dependency === task.id) {
        throw new WorkflowRuleError(
          `Task ${task.id} has an invalid dependency`,
          "INVALID_TEMPLATE",
        );
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const byId = new Map(template.tasks.map((task) => [task.id, task]));
  const visit = (taskId: string): void => {
    if (visiting.has(taskId)) {
      throw new WorkflowRuleError("Task dependencies contain a cycle", "DEPENDENCY_CYCLE");
    }
    if (visited.has(taskId)) return;
    visiting.add(taskId);
    for (const dependency of byId.get(taskId)?.dependencies ?? []) visit(dependency);
    visiting.delete(taskId);
    visited.add(taskId);
  };
  for (const task of template.tasks) visit(task.id);
}

export function launchWorkflow(input: {
  workflowId: string;
  idempotencyKey: string;
  employee: EmployeeSnapshot;
  template: PublishedTemplateVersion;
  actorId: string;
  now: string;
}): WorkflowInstance {
  validateTemplate(input.template);
  if (input.employee.tenantId !== input.template.tenantId) {
    throw new WorkflowRuleError("Employee and template tenant mismatch", "INVALID_TEMPLATE");
  }

  const applicable = input.template.tasks.filter((task) =>
    conditionMatches(input.employee, task.condition),
  );
  const applicableIds = new Set(applicable.map((task) => task.id));
  const instanceIds = new Map(applicable.map((task) => [task.id, `${input.workflowId}:${task.id}`]));

  const tasks: TaskInstance[] = applicable.map((task) => {
    const dependencies = task.dependencies
      .filter((dependency) => applicableIds.has(dependency))
      .map((dependency) => instanceIds.get(dependency))
      .filter((value): value is string => Boolean(value));
    return {
      id: instanceIds.get(task.id) ?? `${input.workflowId}:${task.id}`,
      templateTaskId: task.id,
      title: task.title,
      stage: task.stage,
      ownerRole: task.ownerRole,
      dueDate: addDays(input.employee.startDate, task.dueOffsetDays),
      dueDateLocked: false,
      required: task.required,
      blocking: task.blocking,
      employeeVisible: task.employeeVisible ?? task.ownerRole === "EMPLOYEE",
      dependencies,
      state: dependencies.length ? "BLOCKED" : "READY",
      version: 1,
    };
  });

  return {
    id: input.workflowId,
    tenantId: input.employee.tenantId,
    employeeId: input.employee.id,
    templateVersionId: input.template.id,
    idempotencyKey: input.idempotencyKey,
    state: "ACTIVE",
    startDateAnchor: input.employee.startDate,
    tasks,
    audit: [
      {
        event: "workflow.launched",
        actorId: input.actorId,
        entityId: input.workflowId,
        occurredAt: input.now,
        detail: { templateVersionId: input.template.id, taskCount: tasks.length },
      },
    ],
  };
}

export function startTask(input: {
  workflow: WorkflowInstance;
  taskId: string;
  expectedVersion: number;
  actorId: string;
  now: string;
}): WorkflowInstance {
  const target = input.workflow.tasks.find((task) => task.id === input.taskId);
  if (!target) throw new WorkflowRuleError("Task was not found", "TASK_NOT_FOUND");
  if (target.version !== input.expectedVersion) {
    throw new WorkflowRuleError("Task changed; refresh and try again", "VERSION_CONFLICT");
  }
  if (!target.employeeVisible || target.state !== "READY") {
    throw new WorkflowRuleError("Task is not available to start", "TASK_NOT_ACTIONABLE");
  }
  return {
    ...input.workflow,
    tasks: input.workflow.tasks.map((task) =>
      task.id === input.taskId
        ? { ...task, state: "IN_PROGRESS" as const, version: task.version + 1 }
        : task,
    ),
    audit: [
      ...input.workflow.audit,
      {
        event: "task.started",
        actorId: input.actorId,
        entityId: input.taskId,
        occurredAt: input.now,
        detail: { previousState: target.state },
      },
    ],
  };
}

function dependenciesComplete(task: TaskInstance, tasks: TaskInstance[]): boolean {
  const stateById = new Map(tasks.map((candidate) => [candidate.id, candidate.state]));
  return task.dependencies.every((id) => {
    const state = stateById.get(id);
    return state === "COMPLETED" || state === "SKIPPED";
  });
}

function unlockTasks(tasks: TaskInstance[]): TaskInstance[] {
  return tasks.map((task) => {
    if (task.state !== "BLOCKED" || !dependenciesComplete(task, tasks)) return task;
    return { ...task, state: "READY", version: task.version + 1 };
  });
}

export function completeTask(input: {
  workflow: WorkflowInstance;
  taskId: string;
  expectedVersion: number;
  actorId: string;
  now: string;
}): WorkflowInstance {
  const target = input.workflow.tasks.find((task) => task.id === input.taskId);
  if (!target) throw new WorkflowRuleError("Task was not found", "TASK_NOT_FOUND");
  if (target.version !== input.expectedVersion) {
    throw new WorkflowRuleError("Task changed; refresh and try again", "VERSION_CONFLICT");
  }
  if (!(["READY", "IN_PROGRESS", "PENDING_APPROVAL"] as TaskState[]).includes(target.state)) {
    throw new WorkflowRuleError("Task is not actionable", "TASK_NOT_ACTIONABLE");
  }
  const tasks = unlockTasks(
    input.workflow.tasks.map((task) =>
      task.id === input.taskId
        ? { ...task, state: "COMPLETED" as const, completedAt: input.now, version: task.version + 1 }
        : task,
    ),
  );
  const isComplete = tasks
    .filter((task) => task.required)
    .every((task) => task.state === "COMPLETED" || task.state === "SKIPPED");
  return {
    ...input.workflow,
    state: isComplete ? "COMPLETED" : input.workflow.state,
    tasks,
    audit: [
      ...input.workflow.audit,
      {
        event: "task.completed",
        actorId: input.actorId,
        entityId: input.taskId,
        occurredAt: input.now,
        detail: { previousState: target.state },
      },
    ],
  };
}

export function skipTask(input: {
  workflow: WorkflowInstance;
  taskId: string;
  actorId: string;
  now: string;
  reason: string;
  canSkipRequired: boolean;
}): WorkflowInstance {
  const target = input.workflow.tasks.find((task) => task.id === input.taskId);
  if (!target) throw new WorkflowRuleError("Task was not found", "TASK_NOT_FOUND");
  if (target.required && !input.canSkipRequired) {
    throw new WorkflowRuleError("Required tasks need elevated permission", "SKIP_NOT_AUTHORIZED");
  }
  if (!input.reason.trim()) {
    throw new WorkflowRuleError("Skipping requires a reason", "TASK_NOT_ACTIONABLE");
  }
  const tasks = unlockTasks(
    input.workflow.tasks.map((task) =>
      task.id === input.taskId
        ? { ...task, state: "SKIPPED" as const, completionReason: input.reason, version: task.version + 1 }
        : task,
    ),
  );
  return {
    ...input.workflow,
    tasks,
    audit: [
      ...input.workflow.audit,
      {
        event: "task.skipped",
        actorId: input.actorId,
        entityId: input.taskId,
        occurredAt: input.now,
        detail: { reason: input.reason, required: target.required },
      },
    ],
  };
}

export function calculateReadiness(workflow: WorkflowInstance): ReadinessResult {
  const required = workflow.tasks.filter((task) => task.required);
  const completed = required.filter(
    (task) => task.state === "COMPLETED" || task.state === "SKIPPED",
  );
  const blockers = required
    .filter(
      (task) =>
        task.blocking && task.state !== "COMPLETED" && task.state !== "SKIPPED",
    )
    .map((task) => task.id);
  const percentage = required.length ? Math.round((completed.length / required.length) * 100) : 100;
  return {
    percentage,
    designation: blockers.length ? "BLOCKED" : percentage === 100 ? "READY" : "IN_PROGRESS",
    completedRequired: completed.length,
    totalRequired: required.length,
    incompleteBlockers: blockers,
  };
}

export function previewStartDateChange(
  workflow: WorkflowInstance,
  newStartDate: string,
): StartDateChange[] {
  const previousStart = parseIsoDate(workflow.startDateAnchor);
  const nextStart = parseIsoDate(newStartDate);
  const delta = Math.round((nextStart.valueOf() - previousStart.valueOf()) / 86_400_000);
  return workflow.tasks
    .filter(
      (task) =>
        !task.dueDateLocked &&
        task.state !== "COMPLETED" &&
        task.state !== "SKIPPED" &&
        task.state !== "CANCELLED",
    )
    .map((task) => ({ taskId: task.id, title: task.title, from: task.dueDate, to: addDays(task.dueDate, delta) }));
}

export function applyStartDateChange(input: {
  workflow: WorkflowInstance;
  newStartDate: string;
  actorId: string;
  now: string;
}): WorkflowInstance {
  const changes = previewStartDateChange(input.workflow, input.newStartDate);
  const nextDateByTask = new Map(changes.map((change) => [change.taskId, change.to]));
  return {
    ...input.workflow,
    startDateAnchor: input.newStartDate,
    tasks: input.workflow.tasks.map((task) => {
      const dueDate = nextDateByTask.get(task.id);
      return dueDate ? { ...task, dueDate, version: task.version + 1 } : task;
    }),
    audit: [
      ...input.workflow.audit,
      {
        event: "workflow.start_date_recalculated",
        actorId: input.actorId,
        entityId: input.workflow.id,
        occurredAt: input.now,
        detail: { from: input.workflow.startDateAnchor, to: input.newStartDate, changedTasks: changes.length },
      },
    ],
  };
}
