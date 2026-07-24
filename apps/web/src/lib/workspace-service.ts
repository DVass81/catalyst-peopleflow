import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { withTenant } from "@catalyst/database";
import {
  completeTask,
  launchWorkflow,
  type EqualityCondition,
  type PublishedTemplateVersion,
  type TaskInstance as DomainTask,
  type TaskState,
  type WorkflowInstance as DomainWorkflow,
  type WorkflowState,
} from "@catalyst/domain";
import { z } from "zod";
import type { Principal } from "./principal";
import { summarizeReadiness } from "./readiness";
import { AppError } from "./errors";

const employeeInput = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  position: z.string().trim().min(1).max(120),
  personalEmail: z.email().max(320).optional().or(z.literal("")),
  startDate: z.iso.date(),
  departmentId: z.uuid(),
  locationId: z.uuid(),
  employmentType: z.enum(["Full-time", "Part-time", "Contractor"]),
  workArrangement: z.enum(["On-site", "Hybrid", "Remote"]),
});

const conditionSchema = z.object({
  field: z.enum(["department", "location", "employmentType", "workArrangement", "position"]),
  operator: z.enum(["EQUALS", "NOT_EQUALS"]),
  value: z.string().max(200),
});

export async function getWorkspace(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const [tenant, employees, templateVersions, departments, locations, audit] = await Promise.all([
      transaction.tenant.findUniqueOrThrow({ where: { id: principal.tenantId }, select: { name: true } }),
      transaction.employee.findMany({ where: { tenantId: principal.tenantId, deletedAt: null }, include: { department: true, location: true, portalAccess: true, workflows: { orderBy: { createdAt: "desc" }, take: 1, include: { tasks: { orderBy: [{ dueDate: "asc" }, { title: "asc" }] } } } }, orderBy: { startDate: "asc" } }),
      transaction.templateVersion.findMany({ where: { tenantId: principal.tenantId, state: "PUBLISHED" }, include: { template: true, _count: { select: { tasks: true } } }, orderBy: [{ template: { name: "asc" } }, { version: "desc" }] }),
      transaction.department.findMany({ where: { tenantId: principal.tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      transaction.location.findMany({ where: { tenantId: principal.tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      transaction.auditEvent.findMany({ where: { tenantId: principal.tenantId }, include: { actor: { select: { displayName: true } } }, orderBy: { occurredAt: "desc" }, take: 100 }),
    ]);
    return {
      tenant,
      departments,
      locations,
      templates: templateVersions.map((version) => ({ id: version.id, name: version.template.name, version: version.version, tasks: version._count.tasks })),
      employees: employees.map((employee) => {
        const workflow = employee.workflows[0];
        return {
          id: employee.id,
          name: `${employee.preferredName ?? employee.firstName} ${employee.lastName}`,
          initials: `${employee.preferredName?.[0] ?? employee.firstName[0] ?? ""}${employee.lastName[0] ?? ""}`,
          position: employee.position,
          department: employee.department.name,
          location: employee.location.name,
          startDate: employee.startDate.toISOString().slice(0, 10),
          hasInvitationEmail: Boolean(employee.personalEmail),
          portalStatus: employee.portalAccess?.status ?? null,
          workflowId: workflow?.id ?? null,
          ...summarizeReadiness(workflow?.tasks ?? []),
        };
      }),
      tasks: employees.flatMap((employee) => employee.workflows[0]?.tasks.map((task) => ({ id: task.id, title: task.title, stage: task.stage, ownerRole: task.ownerRole, dueDate: task.dueDate.toISOString(), state: task.state, blocking: task.blocking, required: task.required, version: task.version, employeeName: `${employee.preferredName ?? employee.firstName} ${employee.lastName}` })) ?? []),
      audit: audit.map((event) => ({ id: event.id, eventType: event.eventType, actor: event.actor?.displayName ?? (event.source === "SYSTEM" ? "Catalyst automation" : "Unknown actor"), entityType: event.entityType, occurredAt: event.occurredAt.toISOString() })),
    };
  });
}

export async function createEmployeeRecord(principal: Principal, rawInput: unknown) {
  const input = employeeInput.parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    const [department, location] = await Promise.all([
      transaction.department.findFirst({ where: { id: input.departmentId, tenantId: principal.tenantId, active: true } }),
      transaction.location.findFirst({ where: { id: input.locationId, tenantId: principal.tenantId, active: true } }),
    ]);
    if (!department || !location) throw new Error("Department or location is not available to this organization");
    const employee = await transaction.employee.create({ data: { tenantId: principal.tenantId, firstName: input.firstName, lastName: input.lastName, personalEmail: input.personalEmail || null, position: input.position, startDate: new Date(`${input.startDate}T00:00:00.000Z`), departmentId: department.id, locationId: location.id, employmentType: input.employmentType, workArrangement: input.workArrangement } });
    await transaction.auditEvent.create({ data: { tenantId: principal.tenantId, actorUserId: principal.actorUserId, eventType: "employee.created", entityType: "Employee", entityId: employee.id, source: "USER", next: { firstName: employee.firstName, lastName: employee.lastName, position: employee.position, startDate: input.startDate } } });
    return { id: employee.id };
  });
}

export async function launchEmployeeWorkflow(principal: Principal, rawInput: unknown, idempotencyKey: string) {
  const input = z.object({ employeeId: z.uuid(), templateVersionId: z.uuid() }).parse(rawInput);
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await transaction.idempotencyRecord.findUnique({ where: { tenantId_operation_key: { tenantId: principal.tenantId, operation: "workflow.launch", key: idempotencyKey } } });
    if (existing) {
      if (existing.requestHash !== requestHash) throw new Error("This idempotency key was used with different input");
      return { id: existing.resourceId, replayed: true };
    }
    const [employee, version] = await Promise.all([
      transaction.employee.findFirst({ where: { id: input.employeeId, tenantId: principal.tenantId, deletedAt: null }, include: { department: true, location: true } }),
      transaction.templateVersion.findFirst({ where: { id: input.templateVersionId, tenantId: principal.tenantId, state: "PUBLISHED" }, include: { tasks: { orderBy: { sortOrder: "asc" } } } }),
    ]);
    if (!employee || !version) throw new Error("Employee or published workflow template was not found");
    const template: PublishedTemplateVersion = {
      id: version.id, tenantId: principal.tenantId, templateId: version.templateId, version: version.version, state: "PUBLISHED",
      tasks: version.tasks.map((task) => ({ id: task.key, title: task.title, stage: task.stage, ownerRole: task.ownerRole, dueOffsetDays: task.dueOffsetDays, required: task.required, blocking: task.blocking, employeeVisible: task.employeeVisible, dependencies: task.dependencyKeys, ...(task.condition ? { condition: conditionSchema.parse(task.condition) as EqualityCondition } : {}) })),
    };
    const workflowId = randomUUID();
    const domain = launchWorkflow({ workflowId, idempotencyKey, employee: { id: employee.id, tenantId: principal.tenantId, name: `${employee.firstName} ${employee.lastName}`, startDate: employee.startDate.toISOString().slice(0, 10), department: employee.department.name, location: employee.location.name, employmentType: employee.employmentType, workArrangement: employee.workArrangement, position: employee.position }, template, actorId: principal.actorUserId, now: new Date().toISOString() });
    const idMap = new Map(domain.tasks.map((task) => [task.id, randomUUID()]));
    await transaction.workflowInstance.create({ data: { id: workflowId, tenantId: principal.tenantId, employeeId: employee.id, templateVersionId: version.id, state: domain.state, startDateAnchor: employee.startDate } });
    await transaction.taskInstance.createMany({ data: domain.tasks.map((task) => ({ id: idMap.get(task.id)!, tenantId: principal.tenantId, workflowInstanceId: workflowId, templateTaskKey: task.templateTaskId, title: task.title, stage: task.stage, ownerRole: task.ownerRole, dueDate: new Date(`${task.dueDate}T00:00:00.000Z`), dueDateLocked: task.dueDateLocked, required: task.required, blocking: task.blocking, employeeVisible: task.employeeVisible, state: task.state, version: task.version })) });
    await transaction.taskAssignment.createMany({
      data: domain.tasks.map((task) => ({
        tenantId: principal.tenantId,
        taskId: idMap.get(task.id)!,
        roleKey: task.ownerRole,
      })),
    });
    const dependencies = domain.tasks.flatMap((task) => task.dependencies.map((dependency) => ({ tenantId: principal.tenantId, dependentId: idMap.get(task.id)!, prerequisiteId: idMap.get(dependency)! })));
    if (dependencies.length) await transaction.taskDependency.createMany({ data: dependencies });
    await transaction.auditEvent.create({ data: { tenantId: principal.tenantId, actorUserId: principal.actorUserId, eventType: "workflow.launched", entityType: "WorkflowInstance", entityId: workflowId, source: "USER", metadata: { templateVersionId: version.id, employeeId: employee.id, taskCount: domain.tasks.length } } });
    await transaction.idempotencyRecord.create({ data: { tenantId: principal.tenantId, operation: "workflow.launch", key: idempotencyKey, requestHash, resourceType: "WorkflowInstance", resourceId: workflowId, responseCode: 201, expiresAt: new Date(Date.now() + 86_400_000) } });
    return { id: workflowId, replayed: false };
  });
}

export async function completeTaskRecord(principal: Principal, taskId: string, rawInput: unknown) {
  const input = z.object({ action: z.literal("complete"), expectedVersion: z.number().int().positive() }).parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    const target = await transaction.taskInstance.findFirst({ where: { id: taskId, tenantId: principal.tenantId }, include: { workflowInstance: true } });
    if (!target) throw new AppError("TASK_NOT_FOUND", "Task was not found.", 404);
    const [records, dependencies] = await Promise.all([
      transaction.taskInstance.findMany({ where: { tenantId: principal.tenantId, workflowInstanceId: target.workflowInstanceId } }),
      transaction.taskDependency.findMany({ where: { tenantId: principal.tenantId, dependent: { workflowInstanceId: target.workflowInstanceId } } }),
    ]);
    const deps = new Map<string, string[]>();
    for (const dependency of dependencies) deps.set(dependency.dependentId, [...(deps.get(dependency.dependentId) ?? []), dependency.prerequisiteId]);
    const tasks: DomainTask[] = records.map((task) => ({ id: task.id, templateTaskId: task.templateTaskKey, title: task.title, stage: task.stage, ownerRole: task.ownerRole, dueDate: task.dueDate.toISOString().slice(0, 10), dueDateLocked: task.dueDateLocked, required: task.required, blocking: task.blocking, employeeVisible: task.employeeVisible, dependencies: deps.get(task.id) ?? [], state: task.state as TaskState, version: task.version, ...(task.completedAt ? { completedAt: task.completedAt.toISOString() } : {}), ...(task.completionReason ? { completionReason: task.completionReason } : {}) }));
    const workflow: DomainWorkflow = { id: target.workflowInstance.id, tenantId: principal.tenantId, employeeId: target.workflowInstance.employeeId, templateVersionId: target.workflowInstance.templateVersionId, idempotencyKey: "persisted", state: target.workflowInstance.state as WorkflowState, startDateAnchor: target.workflowInstance.startDateAnchor.toISOString().slice(0, 10), tasks, audit: [] };
    const updated = completeTask({ workflow, taskId, expectedVersion: input.expectedVersion, actorId: principal.actorUserId, now: new Date().toISOString() });
    const updatedTarget = updated.tasks.find((task) => task.id === taskId)!;
    const result = await transaction.taskInstance.updateMany({ where: { id: taskId, tenantId: principal.tenantId, version: input.expectedVersion }, data: { state: updatedTarget.state, completedAt: new Date(updatedTarget.completedAt!), version: { increment: 1 } } });
    if (result.count !== 1) {
      throw new AppError("VERSION_CONFLICT", "Task changed; refresh and try again.", 409);
    }
    for (const changed of updated.tasks.filter((task) => task.id !== taskId)) {
      const original = records.find((task) => task.id === changed.id)!;
      if (original.state !== changed.state) {
        const unlocked = await transaction.taskInstance.updateMany({
          where: {
            id: changed.id,
            tenantId: principal.tenantId,
            state: original.state,
            version: original.version,
          },
          data: { state: changed.state, version: { increment: 1 } },
        });
        if (unlocked.count) {
          await transaction.auditEvent.create({
            data: {
              tenantId: principal.tenantId,
              eventType: "task.dependencies.unlocked",
              entityType: "TaskInstance",
              entityId: changed.id,
              source: "SYSTEM",
              previous: { state: original.state, version: original.version },
              next: { state: changed.state, version: changed.version },
              metadata: { completedPrerequisiteId: taskId },
            },
          });
        }
      }
    }
    if (updated.state !== workflow.state) await transaction.workflowInstance.update({ where: { id: workflow.id }, data: { state: updated.state, completedAt: new Date(), version: { increment: 1 } } });
    await transaction.auditEvent.create({ data: { tenantId: principal.tenantId, actorUserId: principal.actorUserId, eventType: "task.completed", entityType: "TaskInstance", entityId: taskId, source: "USER", previous: { state: target.state, version: target.version }, next: { state: updatedTarget.state, version: updatedTarget.version } } });
    return { id: taskId, state: updatedTarget.state, version: updatedTarget.version };
  });
}
