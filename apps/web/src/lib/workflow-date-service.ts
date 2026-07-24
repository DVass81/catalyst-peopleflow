import "server-only";

import { createHash } from "node:crypto";
import { withTenant } from "@catalyst/database";
import { z } from "zod";
import { AppError } from "./errors";
import type { Principal } from "./principal";

const dateInput = z.object({
  newStartDate: z.iso.date(),
});

const confirmInput = dateInput.extend({
  expectedVersion: z.number().int().positive(),
});

function daysBetween(from: string, to: string): number {
  const left = new Date(`${from}T12:00:00.000Z`).valueOf();
  const right = new Date(`${to}T12:00:00.000Z`).valueOf();
  return Math.round((right - left) / 86_400_000);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function previewWorkflowStartDateChange(
  principal: Principal,
  workflowId: string,
  rawInput: unknown,
) {
  const input = dateInput.parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    const workflow = await transaction.workflowInstance.findFirst({
      where: { id: workflowId, tenantId: principal.tenantId },
      include: {
        employee: { select: { firstName: true, lastName: true } },
        tasks: { orderBy: { dueDate: "asc" } },
      },
    });
    if (!workflow) throw new AppError("WORKFLOW_NOT_FOUND", "The workflow was not found.", 404);
    const current = workflow.startDateAnchor.toISOString().slice(0, 10);
    const delta = daysBetween(current, input.newStartDate);
    const changes = workflow.tasks
      .filter(
        (task) =>
          !task.dueDateLocked &&
          !["COMPLETED", "SKIPPED", "CANCELLED"].includes(task.state),
      )
      .map((task) => ({
        taskId: task.id,
        title: task.title,
        from: task.dueDate.toISOString().slice(0, 10),
        to: addDays(task.dueDate, delta).toISOString().slice(0, 10),
      }));
    return {
      workflowId,
      employeeName: `${workflow.employee.firstName} ${workflow.employee.lastName}`,
      currentStartDate: current,
      newStartDate: input.newStartDate,
      expectedVersion: workflow.version,
      changes,
      completedTasksPreserved: workflow.tasks.filter((task) => task.state === "COMPLETED").length,
    };
  });
}

export async function confirmWorkflowStartDateChange(
  principal: Principal,
  workflowId: string,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = confirmInput.parse(rawInput);
  const requestHash = hash({ workflowId, ...input });
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await transaction.idempotencyRecord.findUnique({
      where: {
        tenantId_operation_key: {
          tenantId: principal.tenantId,
          operation: "workflow.start_date.confirm",
          key: idempotencyKey,
        },
      },
    });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was used with different input.",
          409,
        );
      }
      return { workflowId: existing.resourceId, replayed: true };
    }
    const workflow = await transaction.workflowInstance.findFirst({
      where: { id: workflowId, tenantId: principal.tenantId },
      include: { tasks: true },
    });
    if (!workflow) throw new AppError("WORKFLOW_NOT_FOUND", "The workflow was not found.", 404);
    const current = workflow.startDateAnchor.toISOString().slice(0, 10);
    const delta = daysBetween(current, input.newStartDate);
    const eligible = workflow.tasks.filter(
      (task) =>
        !task.dueDateLocked &&
        !["COMPLETED", "SKIPPED", "CANCELLED"].includes(task.state),
    );
    const claimed = await transaction.workflowInstance.updateMany({
      where: {
        id: workflow.id,
        tenantId: principal.tenantId,
        version: input.expectedVersion,
      },
      data: {
        startDateAnchor: new Date(`${input.newStartDate}T00:00:00.000Z`),
        version: { increment: 1 },
      },
    });
    if (claimed.count !== 1) {
      throw new AppError("VERSION_CONFLICT", "The workflow changed. Preview it again.", 409);
    }
    await transaction.employee.update({
      where: { id: workflow.employeeId },
      data: {
        startDate: new Date(`${input.newStartDate}T00:00:00.000Z`),
        version: { increment: 1 },
      },
    });
    for (const task of eligible) {
      await transaction.taskInstance.update({
        where: { id: task.id },
        data: { dueDate: addDays(task.dueDate, delta), version: { increment: 1 } },
      });
    }
    const taskIds = eligible.map(({ id }) => id);
    if (taskIds.length) {
      await transaction.notificationDelivery.updateMany({
        where: {
          tenantId: principal.tenantId,
          taskId: { in: taskIds },
          state: { in: ["PENDING", "FAILED"] },
        },
        data: { state: "CANCELLED", lastErrorCode: "START_DATE_CHANGED" },
      });
    }
    await Promise.all([
      transaction.auditEvent.create({
        data: {
          tenantId: principal.tenantId,
          actorUserId: principal.actorUserId,
          eventType: "workflow.start_date.recalculated",
          entityType: "WorkflowInstance",
          entityId: workflow.id,
          source: "USER",
          previous: { startDate: current, version: workflow.version },
          next: {
            startDate: input.newStartDate,
            version: workflow.version + 1,
          },
          metadata: {
            changedTaskCount: eligible.length,
            completedTasksPreserved: workflow.tasks.length - eligible.length,
            notificationsCancelled: true,
          },
        },
      }),
      transaction.idempotencyRecord.create({
        data: {
          tenantId: principal.tenantId,
          operation: "workflow.start_date.confirm",
          key: idempotencyKey,
          requestHash,
          resourceType: "WorkflowInstance",
          resourceId: workflow.id,
          responseCode: 200,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      }),
    ]);
    return {
      workflowId: workflow.id,
      startDate: input.newStartDate,
      version: workflow.version + 1,
      changedTasks: eligible.length,
      replayed: false,
    };
  });
}
