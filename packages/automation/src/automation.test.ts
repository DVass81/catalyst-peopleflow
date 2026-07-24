import { describe, expect, it } from "vitest";
import { evaluateAutomationRule, renderApprovedTemplate, retryDelaySeconds } from "./index";

const tasks = [
  {
    id: "task-1",
    employeeId: "employee-1",
    employeeName: "Ava Martinez",
    title: "Review Day One plan",
    ownerRole: "EMPLOYEE",
    departmentId: "operations",
    locationId: "plant-a",
    state: "READY",
    dueDate: "2026-07-24",
    startDate: "2026-07-25",
    blocking: true,
    assigned: false,
  },
  {
    id: "task-2",
    employeeId: "employee-1",
    employeeName: "Ava Martinez",
    title: "Completed item",
    ownerRole: "HR_ADMIN",
    departmentId: "operations",
    locationId: "plant-a",
    state: "COMPLETED",
    dueDate: "2026-07-20",
    startDate: "2026-07-25",
    blocking: true,
    assigned: true,
  },
];

describe("automation rules", () => {
  it("deduplicates reminders by rule, task, and date", () => {
    const actions = evaluateAutomationRule({
      rule: {
        id: "due-1",
        trigger: "TASK_DUE",
        action: "SEND_REMINDER",
        enabled: true,
        config: { daysBefore: 1 },
      },
      tasks,
      now: new Date("2026-07-23T14:00:00.000Z"),
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.dedupeKey).toBe(
      "due-1:reminder:task-1:2026-07-24:2026-07-23",
    );
  });

  it("never reminds terminal tasks", () => {
    const actions = evaluateAutomationRule({
      rule: {
        id: "due-1",
        trigger: "TASK_DUE",
        action: "SEND_REMINDER",
        enabled: true,
        config: { daysBefore: 3, includeOverdue: true },
      },
      tasks,
      now: new Date("2026-07-23T14:00:00.000Z"),
    });
    expect(actions.every(({ taskId }) => taskId !== "task-2")).toBe(true);
  });

  it("creates one start-date reminder per employee", () => {
    const actions = evaluateAutomationRule({
      rule: {
        id: "start-1",
        trigger: "START_DATE_APPROACHING",
        action: "SEND_REMINDER",
        enabled: true,
        config: { daysBefore: 2 },
      },
      tasks,
      now: new Date("2026-07-23T14:00:00.000Z"),
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      employeeId: "employee-1",
      taskId: null,
      dedupeKey: "start-1:start-date:employee-1:2026-07-25",
    });
  });

  it("filters assignment rules by role and location", () => {
    const actions = evaluateAutomationRule({
      rule: {
        id: "assign-1",
        trigger: "WORKFLOW_LAUNCHED",
        action: "ASSIGN_ROLE",
        enabled: true,
        config: { ownerRoles: ["EMPLOYEE"], locationIds: ["plant-a"] },
      },
      tasks,
      now: new Date("2026-07-23T14:00:00.000Z"),
    });
    expect(actions.map(({ taskId }) => taskId)).toEqual(["task-1"]);
  });

  it("escalates incomplete blockers near Day One", () => {
    const actions = evaluateAutomationRule({
      rule: {
        id: "risk-1",
        trigger: "BLOCKER_RISK",
        action: "ESCALATE",
        enabled: true,
        config: { withinDaysOfStart: 2 },
      },
      tasks,
      now: new Date("2026-07-23T14:00:00.000Z"),
    });
    expect(actions.map(({ taskId }) => taskId)).toEqual(["task-1"]);
  });

  it("uses bounded exponential retry delays", () => {
    expect(retryDelaySeconds(1)).toBe(60);
    expect(retryDelaySeconds(20)).toBe(21_600);
  });

  it("renders only declared approved-template values", () => {
    expect(renderApprovedTemplate("Hello {{employeeName}}", { employeeName: "Ava" })).toBe("Hello Ava");
    expect(() => renderApprovedTemplate("Due {{dueDate}}", {})).toThrow("Missing approved template value");
  });
});
