import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { Prisma, type TenantTransaction, withTenant } from "@catalyst/database";
import { z } from "zod";
import type { EmployeePrincipal } from "./principal";
import { AppError } from "./errors";
import { summarizeReadiness } from "./readiness";

const startTaskInput = z.object({
  expectedVersion: z.number().int().positive(),
});

const helpRequestInput = z.object({
  subject: z.string().trim().min(3).max(140),
  description: z.string().trim().min(3).max(2000),
});

const reassignmentInput = z.object({
  taskId: z.uuid(),
  reason: z.string().trim().min(3).max(1000),
});

function requestHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

async function findIdempotent(
  transaction: TenantTransaction,
  tenantId: string,
  operation: string,
  key: string,
  hash: string,
) {
  const existing = await transaction.idempotencyRecord.findUnique({
    where: { tenantId_operation_key: { tenantId, operation, key } },
  });
  if (existing && existing.requestHash !== hash) {
    throw new AppError(
      "IDEMPOTENCY_CONFLICT",
      "This idempotency key was already used with different input.",
      409,
    );
  }
  return existing;
}

async function saveIdempotency(
  transaction: TenantTransaction,
  input: {
    tenantId: string;
    operation: string;
    key: string;
    hash: string;
    resourceType: string;
    resourceId: string;
    responseCode?: number;
  },
) {
  await transaction.idempotencyRecord.create({
    data: {
      tenantId: input.tenantId,
      operation: input.operation,
      key: input.key,
      requestHash: input.hash,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      responseCode: input.responseCode ?? 200,
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
}

export async function getEmployeePortalSnapshot(principal: EmployeePrincipal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const [tenant, employee, helpRequests, conversations] = await Promise.all([
      transaction.tenant.findUniqueOrThrow({
        where: { id: principal.tenantId },
        select: {
          brandName: true,
          name: true,
          conciergeEnabled: true,
          safeActionsEnabled: true,
        },
      }),
      transaction.employee.findFirst({
        where: { id: principal.employeeId, tenantId: principal.tenantId, deletedAt: null },
        include: {
          department: true,
          location: true,
          workflows: {
            where: { state: { in: ["ACTIVE", "PAUSED", "COMPLETED"] } },
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              tasks: {
                where: { employeeVisible: true },
                orderBy: [{ dueDate: "asc" }, { title: "asc" }],
              },
            },
          },
        },
      }),
      transaction.employeeHelpRequest.findMany({
        where: { tenantId: principal.tenantId, employeeId: principal.employeeId },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, type: true, status: true, subject: true, createdAt: true },
      }),
      transaction.aIConversation.findMany({
        where: {
          tenantId: principal.tenantId,
          employeeId: principal.employeeId,
          expiresAt: { gt: new Date() },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, title: true, updatedAt: true },
      }),
    ]);
    if (!employee) throw new AppError("EMPLOYEE_NOT_FOUND", "Employee portal record was not found.", 404);
    const workflow = employee.workflows[0];
    const allWorkflowTasks = workflow
      ? await transaction.taskInstance.findMany({
          where: { tenantId: principal.tenantId, workflowInstanceId: workflow.id },
        })
      : [];
    return {
      tenant,
      employee: {
        id: employee.id,
        name: `${employee.preferredName ?? employee.firstName} ${employee.lastName}`,
        firstName: employee.preferredName ?? employee.firstName,
        position: employee.position,
        department: employee.department.name,
        location: employee.location.name,
        managerName: employee.managerName,
        startDate: employee.startDate.toISOString().slice(0, 10),
      },
      workflow: workflow
        ? {
            id: workflow.id,
            state: workflow.state,
            ...summarizeReadiness(allWorkflowTasks),
          }
        : null,
      tasks:
        workflow?.tasks.map((task) => ({
          id: task.id,
          title: task.title,
          stage: task.stage,
          dueDate: task.dueDate.toISOString().slice(0, 10),
          state: task.state,
          blocking: task.blocking,
          required: task.required,
          version: task.version,
        })) ?? [],
      helpRequests: helpRequests.map((request) => ({
        ...request,
        createdAt: request.createdAt.toISOString(),
      })),
      conversations: conversations.map((conversation) => ({
        ...conversation,
        updatedAt: conversation.updatedAt.toISOString(),
      })),
    };
  });
}

async function startTaskInTransaction(
  transaction: TenantTransaction,
  principal: EmployeePrincipal,
  taskId: string,
  expectedVersion: number,
) {
  const task = await transaction.taskInstance.findFirst({
    where: {
      id: taskId,
      tenantId: principal.tenantId,
      employeeVisible: true,
      workflowInstance: { employeeId: principal.employeeId },
    },
  });
  if (!task) throw new AppError("TASK_NOT_FOUND", "This task is not available in your portal.", 404);
  if (task.state !== "READY") {
    throw new AppError("TASK_NOT_ACTIONABLE", "Only a ready task can be started.", 422);
  }
  const updated = await transaction.taskInstance.updateMany({
    where: {
      id: task.id,
      tenantId: principal.tenantId,
      state: "READY",
      version: expectedVersion,
    },
    data: { state: "IN_PROGRESS", version: { increment: 1 } },
  });
  if (updated.count !== 1) {
    throw new AppError("VERSION_CONFLICT", "This task changed. Refresh and try again.", 409);
  }
  await transaction.auditEvent.create({
    data: {
      tenantId: principal.tenantId,
      actorUserId: principal.actorUserId,
      eventType: "employee.task.started",
      entityType: "TaskInstance",
      entityId: task.id,
      source: "USER",
      previous: { state: task.state, version: task.version },
      next: { state: "IN_PROGRESS", version: task.version + 1 },
    },
  });
  return { id: task.id, state: "IN_PROGRESS" as const, version: task.version + 1 };
}

export async function startEmployeeTask(
  principal: EmployeePrincipal,
  taskId: string,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = startTaskInput.parse(rawInput);
  const hash = requestHash({ taskId, ...input });
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await findIdempotent(
      transaction,
      principal.tenantId,
      "employee.task.start",
      idempotencyKey,
      hash,
    );
    if (existing?.resourceId) {
      const task = await transaction.taskInstance.findFirst({
        where: {
          id: existing.resourceId,
          tenantId: principal.tenantId,
          workflowInstance: { employeeId: principal.employeeId },
        },
        select: { id: true, state: true, version: true },
      });
      if (!task) throw new AppError("REPLAY_RESOURCE_MISSING", "The prior result is unavailable.", 409);
      return { ...task, replayed: true };
    }
    const result = await startTaskInTransaction(
      transaction,
      principal,
      taskId,
      input.expectedVersion,
    );
    await saveIdempotency(transaction, {
      tenantId: principal.tenantId,
      operation: "employee.task.start",
      key: idempotencyKey,
      hash,
      resourceType: "TaskInstance",
      resourceId: result.id,
    });
    return { ...result, replayed: false };
  });
}

async function createHelpRequestInTransaction(
  transaction: TenantTransaction,
  principal: EmployeePrincipal,
  input: {
    subject: string;
    description: string;
    type: "GENERAL" | "REASSIGNMENT";
    interactionId?: string;
  },
) {
  const record = await transaction.employeeHelpRequest.create({
    data: {
      tenantId: principal.tenantId,
      employeeId: principal.employeeId,
      interactionId: input.interactionId,
      type: input.type,
      subject: input.subject,
      descriptionRedacted: input.description,
    },
  });
  await transaction.auditEvent.create({
    data: {
      tenantId: principal.tenantId,
      actorUserId: principal.actorUserId,
      eventType: input.type === "REASSIGNMENT" ? "employee.reassignment.requested" : "employee.help.requested",
      entityType: "EmployeeHelpRequest",
      entityId: record.id,
      source: "USER",
      metadata: { type: input.type, assignedRole: record.assignedRole },
    },
  });
  return record;
}

export async function createEmployeeHelpRequest(
  principal: EmployeePrincipal,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = helpRequestInput.parse(rawInput);
  const hash = requestHash(input);
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await findIdempotent(
      transaction,
      principal.tenantId,
      "employee.help.create",
      idempotencyKey,
      hash,
    );
    if (existing?.resourceId) return { id: existing.resourceId, replayed: true };
    const record = await createHelpRequestInTransaction(transaction, principal, {
      ...input,
      type: "GENERAL",
    });
    await saveIdempotency(transaction, {
      tenantId: principal.tenantId,
      operation: "employee.help.create",
      key: idempotencyKey,
      hash,
      resourceType: "EmployeeHelpRequest",
      resourceId: record.id,
      responseCode: 201,
    });
    return { id: record.id, replayed: false };
  });
}

export async function requestEmployeeTaskReassignment(
  principal: EmployeePrincipal,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = reassignmentInput.parse(rawInput);
  const hash = requestHash(input);
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await findIdempotent(
      transaction,
      principal.tenantId,
      "employee.reassignment.create",
      idempotencyKey,
      hash,
    );
    if (existing?.resourceId) return { id: existing.resourceId, replayed: true };
    const task = await transaction.taskInstance.findFirst({
      where: {
        id: input.taskId,
        tenantId: principal.tenantId,
        employeeVisible: true,
        workflowInstance: { employeeId: principal.employeeId },
      },
      select: { id: true, title: true },
    });
    if (!task) throw new AppError("TASK_NOT_FOUND", "This task is not available in your portal.", 404);
    const record = await createHelpRequestInTransaction(transaction, principal, {
      subject: `Reassignment request: ${task.title}`,
      description: input.reason,
      type: "REASSIGNMENT",
    });
    await saveIdempotency(transaction, {
      tenantId: principal.tenantId,
      operation: "employee.reassignment.create",
      key: idempotencyKey,
      hash,
      resourceType: "EmployeeHelpRequest",
      resourceId: record.id,
      responseCode: 201,
    });
    return { id: record.id, replayed: false };
  });
}

const proposalPayload = z.object({
  taskId: z.uuid().nullable().optional(),
  expectedVersion: z.number().int().positive().nullable().optional(),
  notificationId: z.uuid().nullable().optional(),
  subject: z.string().max(140).nullable().optional(),
  reason: z.string().max(1000).nullable().optional(),
});

export async function confirmAIAction(
  principal: EmployeePrincipal,
  proposalId: string,
  idempotencyKey: string,
) {
  const hash = requestHash({ proposalId });
  return withTenant(principal.tenantId, async (transaction) => {
    const tenant = await transaction.tenant.findUniqueOrThrow({
      where: { id: principal.tenantId },
      select: { safeActionsEnabled: true },
    });
    if (!tenant.safeActionsEnabled) {
      throw new AppError("SAFE_ACTIONS_DISABLED", "Concierge actions are not enabled for this organization.", 503);
    }
    const existing = await findIdempotent(
      transaction,
      principal.tenantId,
      "ai.action.confirm",
      idempotencyKey,
      hash,
    );
    if (existing?.resourceId) return { id: existing.resourceId, status: "EXECUTED", replayed: true };
    const proposal = await transaction.aIActionProposal.findFirst({
      where: {
        id: proposalId,
        tenantId: principal.tenantId,
        employeeId: principal.employeeId,
      },
    });
    if (!proposal) throw new AppError("ACTION_NOT_FOUND", "This action proposal was not found.", 404);
    if (proposal.status !== "PROPOSED" || proposal.expiresAt <= new Date()) {
      throw new AppError("ACTION_EXPIRED", "This action is no longer available.", 409);
    }
    const payload = proposalPayload.parse(proposal.payload);
    const claimed = await transaction.aIActionProposal.updateMany({
      where: {
        id: proposal.id,
        tenantId: principal.tenantId,
        status: "PROPOSED",
        version: proposal.version,
      },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        idempotencyKey,
        version: { increment: 1 },
      },
    });
    if (claimed.count !== 1) {
      throw new AppError("ACTION_CONFLICT", "This action changed. Refresh and try again.", 409);
    }

    let result: Record<string, unknown>;
    if (proposal.type === "START_TASK") {
      if (!payload.taskId || !payload.expectedVersion) {
        throw new AppError("INVALID_ACTION", "The task action is incomplete.", 422);
      }
      result = await startTaskInTransaction(
        transaction,
        principal,
        payload.taskId,
        payload.expectedVersion,
      );
    } else if (proposal.type === "REQUEST_HELP" || proposal.type === "REQUEST_REASSIGNMENT") {
      const record = await createHelpRequestInTransaction(transaction, principal, {
        subject: payload.subject ?? (proposal.type === "REQUEST_HELP" ? "Question for HR" : "Task reassignment request"),
        description: payload.reason ?? "Requested from the employee concierge.",
        type: proposal.type === "REQUEST_HELP" ? "GENERAL" : "REASSIGNMENT",
        interactionId: proposal.interactionId,
      });
      result = { helpRequestId: record.id };
    } else if (proposal.type === "ACKNOWLEDGE_REMINDER") {
      if (!payload.notificationId) {
        throw new AppError("INVALID_ACTION", "The reminder action is incomplete.", 422);
      }
      const updated = await transaction.notificationDelivery.updateMany({
        where: {
          id: payload.notificationId,
          tenantId: principal.tenantId,
          employeeId: principal.employeeId,
        },
        data: { acknowledgedAt: new Date() },
      });
      if (updated.count !== 1) throw new AppError("REMINDER_NOT_FOUND", "The reminder was not found.", 404);
      result = { notificationId: payload.notificationId, acknowledged: true };
    } else {
      result = { href: payload.taskId ? `/employee#task-${payload.taskId}` : "/employee" };
    }

    await transaction.aIActionProposal.update({
      where: { id: proposal.id },
      data: {
        status: "EXECUTED",
        executedAt: new Date(),
        result: json(result),
        version: { increment: 1 },
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "ai.action.executed",
        entityType: "AIActionProposal",
        entityId: proposal.id,
        source: "USER",
        metadata: { proposalType: proposal.type, proposedByAI: true },
      },
    });
    await saveIdempotency(transaction, {
      tenantId: principal.tenantId,
      operation: "ai.action.confirm",
      key: idempotencyKey,
      hash,
      resourceType: "AIActionProposal",
      resourceId: proposal.id,
    });
    return { id: proposal.id, status: "EXECUTED", result, replayed: false };
  });
}

export function newIdempotencyKey(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
