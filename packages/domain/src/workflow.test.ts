import { describe, expect, it } from "vitest";
import {
  applyStartDateChange,
  calculateReadiness,
  completeTask,
  launchWorkflow,
  startTask,
  type EmployeeSnapshot,
  type PublishedTemplateVersion,
  validateTemplate,
  WorkflowRuleError,
} from "./workflow";

const employee: EmployeeSnapshot = {
  id: "employee-1",
  tenantId: "tenant-1",
  name: "Ava Martinez",
  startDate: "2026-07-27",
  department: "Operations",
  location: "Plant A",
  employmentType: "Full-time",
  workArrangement: "On-site",
  position: "Production Welder II",
};

const template: PublishedTemplateVersion = {
  id: "version-4",
  tenantId: "tenant-1",
  templateId: "welder",
  version: 4,
  state: "PUBLISHED",
  tasks: [
    {
      id: "certification",
      title: "Verify welding certification",
      stage: "Compliance",
      ownerRole: "SAFETY_ADMIN",
      dueOffsetDays: -3,
      required: true,
      blocking: true,
      dependencies: [],
      condition: { field: "department", operator: "EQUALS", value: "Operations" },
    },
    {
      id: "orientation",
      title: "Schedule safety orientation",
      stage: "First day",
      ownerRole: "SAFETY_ADMIN",
      dueOffsetDays: 0,
      required: true,
      blocking: true,
      dependencies: ["certification"],
    },
    {
      id: "optional-tour",
      title: "Leadership welcome",
      stage: "First week",
      ownerRole: "MANAGER",
      dueOffsetDays: 2,
      required: false,
      blocking: false,
      employeeVisible: true,
      dependencies: [],
    },
  ],
};

function launched() {
  return launchWorkflow({
    workflowId: "workflow-1",
    idempotencyKey: "launch-1",
    employee,
    template,
    actorId: "hr-1",
    now: "2026-07-22T14:00:00.000Z",
  });
}

describe("workflow domain", () => {
  it("generates applicable tasks with dependency blocking and due dates", () => {
    const workflow = launched();
    expect(workflow.tasks).toHaveLength(3);
    expect(workflow.tasks[0]).toMatchObject({ dueDate: "2026-07-24", state: "READY" });
    expect(workflow.tasks[1]).toMatchObject({ dueDate: "2026-07-27", state: "BLOCKED" });
  });

  it("unlocks dependencies and preserves optimistic concurrency", () => {
    const workflow = launched();
    const certification = workflow.tasks[0]!;
    const updated = completeTask({
      workflow,
      taskId: certification.id,
      expectedVersion: 1,
      actorId: "safety-1",
      now: "2026-07-23T10:00:00.000Z",
    });
    expect(updated.tasks[1]?.state).toBe("READY");
    expect(() =>
      completeTask({
        workflow: updated,
        taskId: certification.id,
        expectedVersion: 1,
        actorId: "safety-1",
        now: "2026-07-23T10:01:00.000Z",
      }),
    ).toThrowError(WorkflowRuleError);
  });

  it("lets employees start only visible ready tasks", () => {
    const workflow = launched();
    const employeeTask = workflow.tasks[2]!;
    const updated = startTask({
      workflow,
      taskId: employeeTask.id,
      expectedVersion: employeeTask.version,
      actorId: "employee-user",
      now: "2026-07-23T10:00:00.000Z",
    });
    expect(updated.tasks[2]).toMatchObject({ state: "IN_PROGRESS", version: 2 });
    expect(() =>
      startTask({
        workflow,
        taskId: workflow.tasks[0]!.id,
        expectedVersion: 1,
        actorId: "employee-user",
        now: "2026-07-23T10:00:00.000Z",
      }),
    ).toThrowError("not available");
  });

  it("keeps optional tasks outside readiness and blockers authoritative", () => {
    const workflow = launched();
    expect(calculateReadiness(workflow)).toMatchObject({ percentage: 0, designation: "BLOCKED", totalRequired: 2 });
    const first = completeTask({ workflow, taskId: workflow.tasks[0]!.id, expectedVersion: 1, actorId: "safety-1", now: "2026-07-23T10:00:00.000Z" });
    const second = completeTask({ workflow: first, taskId: first.tasks[1]!.id, expectedVersion: 2, actorId: "safety-1", now: "2026-07-27T13:00:00.000Z" });
    expect(calculateReadiness(second)).toMatchObject({ percentage: 100, designation: "READY" });
  });

  it("moves only eligible incomplete dates after explicit recalculation", () => {
    const workflow = launched();
    const completed = completeTask({ workflow, taskId: workflow.tasks[0]!.id, expectedVersion: 1, actorId: "safety-1", now: "2026-07-23T10:00:00.000Z" });
    const changed = applyStartDateChange({ workflow: completed, newStartDate: "2026-07-29", actorId: "hr-1", now: "2026-07-23T11:00:00.000Z" });
    expect(changed.tasks[0]?.dueDate).toBe("2026-07-24");
    expect(changed.tasks[1]?.dueDate).toBe("2026-07-29");
  });

  it("rejects circular dependencies", () => {
    const invalid: PublishedTemplateVersion = {
      ...template,
      tasks: [
        { ...template.tasks[0]!, dependencies: ["orientation"] },
        { ...template.tasks[1]!, dependencies: ["certification"] },
      ],
    };
    expect(() => validateTemplate(invalid)).toThrowError("cycle");
  });
});
