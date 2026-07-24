export type AutomationTrigger =
  | "WORKFLOW_LAUNCHED"
  | "TASK_DUE"
  | "START_DATE_APPROACHING"
  | "BLOCKER_RISK"
  | "START_DATE_CHANGED"
  | "DAILY_SUMMARY";

export type AutomationAction =
  | "ASSIGN_ROLE"
  | "SEND_REMINDER"
  | "ESCALATE"
  | "RESCHEDULE_NOTIFICATIONS"
  | "SEND_DAILY_SUMMARY";

export interface AutomationRuleDefinition {
  id: string;
  trigger: AutomationTrigger;
  action: AutomationAction;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface AutomationTaskFact {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  ownerRole: string;
  departmentId: string;
  locationId: string;
  state: string;
  dueDate: string;
  startDate: string;
  blocking: boolean;
  assigned: boolean;
}

export interface ProposedAutomation {
  ruleId: string;
  action: AutomationAction;
  taskId: string | null;
  employeeId: string | null;
  reason: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
}

const terminalStates = new Set(["COMPLETED", "SKIPPED", "CANCELLED"]);

function isoDay(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function dayDelta(from: string, to: string): number {
  const left = new Date(`${from}T12:00:00.000Z`).valueOf();
  const right = new Date(`${to}T12:00:00.000Z`).valueOf();
  return Math.round((right - left) / 86_400_000);
}

function numberConfig(config: Record<string, unknown>, key: string, fallback: number): number {
  const value = config[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringListConfig(config: Record<string, unknown>, key: string): string[] {
  const value = config[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function evaluateAutomationRule(input: {
  rule: AutomationRuleDefinition;
  tasks: AutomationTaskFact[];
  now: Date;
}): ProposedAutomation[] {
  if (!input.rule.enabled) return [];
  const today = isoDay(input.now);

  if (input.rule.trigger === "WORKFLOW_LAUNCHED" && input.rule.action === "ASSIGN_ROLE") {
    const ownerRoles = stringListConfig(input.rule.config, "ownerRoles");
    const departmentIds = stringListConfig(input.rule.config, "departmentIds");
    const locationIds = stringListConfig(input.rule.config, "locationIds");
    return input.tasks
      .filter(
        (task) =>
          !task.assigned &&
          !terminalStates.has(task.state) &&
          (!ownerRoles.length || ownerRoles.includes(task.ownerRole)) &&
          (!departmentIds.length || departmentIds.includes(task.departmentId)) &&
          (!locationIds.length || locationIds.includes(task.locationId)),
      )
      .map((task) => ({
        ruleId: input.rule.id,
        action: input.rule.action,
        taskId: task.id,
        employeeId: task.employeeId,
        reason: `Assign ${task.title} to the ${task.ownerRole} queue.`,
        dedupeKey: `${input.rule.id}:assign:${task.id}`,
        payload: { roleKey: task.ownerRole },
      }));
  }

  if (
    input.rule.trigger === "START_DATE_APPROACHING" &&
    input.rule.action === "SEND_REMINDER"
  ) {
    const daysBefore = numberConfig(input.rule.config, "daysBefore", 3);
    const employees = new Map(
      input.tasks.map((task) => [
        task.employeeId,
        {
          employeeId: task.employeeId,
          employeeName: task.employeeName,
          startDate: task.startDate,
        },
      ]),
    );
    return [...employees.values()]
      .filter((employee) => dayDelta(today, employee.startDate) === daysBefore)
      .map((employee) => ({
        ruleId: input.rule.id,
        action: input.rule.action,
        taskId: null,
        employeeId: employee.employeeId,
        reason: `${employee.employeeName}'s start date is ${employee.startDate}.`,
        dedupeKey: `${input.rule.id}:start-date:${employee.employeeId}:${employee.startDate}`,
        payload: {
          startDate: employee.startDate,
          employeeName: employee.employeeName,
        },
      }));
  }

  if (input.rule.trigger === "TASK_DUE" && input.rule.action === "SEND_REMINDER") {
    const daysBefore = numberConfig(input.rule.config, "daysBefore", 1);
    const includeOverdue = input.rule.config.includeOverdue !== false;
    return input.tasks
      .filter((task) => {
        if (terminalStates.has(task.state)) return false;
        const daysUntilDue = dayDelta(today, task.dueDate);
        return daysUntilDue === daysBefore || (includeOverdue && daysUntilDue < 0);
      })
      .map((task) => ({
        ruleId: input.rule.id,
        action: input.rule.action,
        taskId: task.id,
        employeeId: task.employeeId,
        reason: `${task.title} is due ${task.dueDate}.`,
        dedupeKey: `${input.rule.id}:reminder:${task.id}:${task.dueDate}:${today}`,
        payload: { dueDate: task.dueDate, title: task.title, employeeName: task.employeeName },
      }));
  }

  if (input.rule.trigger === "BLOCKER_RISK" && input.rule.action === "ESCALATE") {
    const withinDays = numberConfig(input.rule.config, "withinDaysOfStart", 2);
    return input.tasks
      .filter(
        (task) =>
          task.blocking &&
          !terminalStates.has(task.state) &&
          dayDelta(today, task.startDate) <= withinDays,
      )
      .map((task) => ({
        ruleId: input.rule.id,
        action: input.rule.action,
        taskId: task.id,
        employeeId: task.employeeId,
        reason: `${task.title} blocks Day One readiness.`,
        dedupeKey: `${input.rule.id}:escalation:${task.id}:${task.startDate}:${today}`,
        payload: { startDate: task.startDate, title: task.title, employeeName: task.employeeName },
      }));
  }

  if (input.rule.trigger === "DAILY_SUMMARY" && input.rule.action === "SEND_DAILY_SUMMARY") {
    const open = input.tasks.filter((task) => !terminalStates.has(task.state));
    const blockers = open.filter((task) => task.blocking);
    return [
      {
        ruleId: input.rule.id,
        action: input.rule.action,
        taskId: null,
        employeeId: null,
        reason: `${open.length} open tasks and ${blockers.length} blockers require visibility.`,
        dedupeKey: `${input.rule.id}:summary:${today}`,
        payload: { openTasks: open.length, blockers: blockers.length },
      },
    ];
  }

  return [];
}

export function retryDelaySeconds(attempt: number): number {
  return Math.min(21_600, 60 * 2 ** Math.max(0, attempt - 1));
}

export function renderApprovedTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Missing approved template value: ${key}`);
    return String(value);
  });
}
