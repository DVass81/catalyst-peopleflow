import "server-only";

import {
  evaluateAutomationRule,
  renderApprovedTemplate,
  retryDelaySeconds,
  type AutomationTaskFact,
} from "@catalyst/automation";
import { database, Prisma, type TenantTransaction, withTenant } from "@catalyst/database";
import { Resend } from "resend";
import { z } from "zod";
import { AppError } from "./errors";
import type { Principal } from "./principal";

const triggerValues = [
  "WORKFLOW_LAUNCHED",
  "TASK_DUE",
  "START_DATE_APPROACHING",
  "BLOCKER_RISK",
  "START_DATE_CHANGED",
  "DAILY_SUMMARY",
] as const;
const actionValues = [
  "ASSIGN_ROLE",
  "SEND_REMINDER",
  "ESCALATE",
  "RESCHEDULE_NOTIFICATIONS",
  "SEND_DAILY_SUMMARY",
] as const;

const automationRuleInput = z.object({
  name: z.string().trim().min(3).max(120),
  trigger: z.enum(triggerValues),
  action: z.enum(actionValues),
  enabled: z.boolean().default(false),
  notificationTemplateId: z.uuid().nullable().optional(),
  config: z
    .object({
      daysBefore: z.number().int().min(0).max(30).optional(),
      includeOverdue: z.boolean().optional(),
      withinDaysOfStart: z.number().int().min(0).max(30).optional(),
      ownerRoles: z.array(z.string().trim().min(2).max(80)).max(50).optional(),
      departmentIds: z.array(z.uuid()).max(100).optional(),
      locationIds: z.array(z.uuid()).max(100).optional(),
    })
    .passthrough()
    .default({}),
});

const notificationTemplateInput = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9-]{2,79}$/),
  name: z.string().trim().min(3).max(120),
  subjectTemplate: z.string().trim().min(3).max(180),
  bodyTemplate: z.string().trim().min(10).max(5000),
});

const allowedPairs = new Set([
  "WORKFLOW_LAUNCHED:ASSIGN_ROLE",
  "TASK_DUE:SEND_REMINDER",
  "START_DATE_APPROACHING:SEND_REMINDER",
  "BLOCKER_RISK:ESCALATE",
  "START_DATE_CHANGED:RESCHEDULE_NOTIFICATIONS",
  "DAILY_SUMMARY:SEND_DAILY_SUMMARY",
]);

const allowedTemplateVariables = new Set([
  "employeeName",
  "taskTitle",
  "dueDate",
  "startDate",
  "portalUrl",
  "openTasks",
  "blockers",
  "organizationName",
]);

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function validateTemplateVariables(subject: string, body: string) {
  const combined = `${subject}\n${body}`;
  const matches = combined.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g);
  for (const match of matches) {
    if (!allowedTemplateVariables.has(match[1]!)) {
      throw new AppError(
        "TEMPLATE_VARIABLE_INVALID",
        `The template variable ${match[1]} is not supported.`,
        422,
      );
    }
  }
  if (/[\r\n]/.test(subject)) {
    throw new AppError("TEMPLATE_SUBJECT_INVALID", "Email subjects cannot contain line breaks.", 422);
  }
}

export async function listNotificationTemplates(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const records = await transaction.notificationTemplate.findMany({
      where: { tenantId: principal.tenantId },
      orderBy: [{ key: "asc" }, { version: "desc" }],
    });
    return records.map((record) => ({
      id: record.id,
      key: record.key,
      version: record.version,
      name: record.name,
      subjectTemplate: record.subjectTemplate,
      bodyTemplate: record.bodyTemplate,
      state: record.state,
      approvedAt: record.approvedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
    }));
  });
}

export async function createNotificationTemplate(
  principal: Principal,
  rawInput: unknown,
) {
  const input = notificationTemplateInput.parse(rawInput);
  validateTemplateVariables(input.subjectTemplate, input.bodyTemplate);
  return withTenant(principal.tenantId, async (transaction) => {
    const latest = await transaction.notificationTemplate.aggregate({
      where: { tenantId: principal.tenantId, key: input.key },
      _max: { version: true },
    });
    const record = await transaction.notificationTemplate.create({
      data: {
        tenantId: principal.tenantId,
        key: input.key,
        version: (latest._max.version ?? 0) + 1,
        name: input.name,
        subjectTemplate: input.subjectTemplate,
        bodyTemplate: input.bodyTemplate,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "notification_template.created",
        entityType: "NotificationTemplate",
        entityId: record.id,
        source: "USER",
        metadata: { key: record.key, version: record.version },
      },
    });
    return { id: record.id, state: record.state, version: record.version };
  });
}

export async function approveNotificationTemplate(
  principal: Principal,
  templateId: string,
) {
  return withTenant(principal.tenantId, async (transaction) => {
    const template = await transaction.notificationTemplate.findFirst({
      where: { id: templateId, tenantId: principal.tenantId, state: "DRAFT" },
    });
    if (!template) {
      throw new AppError(
        "NOTIFICATION_TEMPLATE_NOT_DRAFT",
        "Only a draft notification template can be approved.",
        422,
      );
    }
    validateTemplateVariables(template.subjectTemplate, template.bodyTemplate);
    await transaction.notificationTemplate.updateMany({
      where: {
        tenantId: principal.tenantId,
        key: template.key,
        state: "APPROVED",
        id: { not: template.id },
      },
      data: { state: "ARCHIVED" },
    });
    const approved = await transaction.notificationTemplate.update({
      where: { id: template.id },
      data: {
        state: "APPROVED",
        approvedAt: new Date(),
        approvedByUserId: principal.actorUserId,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "notification_template.approved",
        entityType: "NotificationTemplate",
        entityId: template.id,
        source: "USER",
        metadata: { key: template.key, version: template.version },
      },
    });
    return { id: approved.id, state: approved.state, approvedAt: approved.approvedAt?.toISOString() };
  });
}

export async function listAutomationRules(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const [tenant, rules] = await Promise.all([
      transaction.tenant.findUniqueOrThrow({
        where: { id: principal.tenantId },
        select: { operationsAutopilotEnabled: true },
      }),
      transaction.automationRule.findMany({
        where: { tenantId: principal.tenantId },
        include: { notificationTemplate: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return {
      enabled: tenant.operationsAutopilotEnabled,
      rules: rules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        trigger: rule.trigger,
        action: rule.action,
        enabled: rule.enabled,
        config: rule.config,
        version: rule.version,
        notificationTemplate: rule.notificationTemplate
          ? {
              id: rule.notificationTemplate.id,
              name: rule.notificationTemplate.name,
              state: rule.notificationTemplate.state,
            }
          : null,
      })),
    };
  });
}

export async function createAutomationRule(
  principal: Principal,
  rawInput: unknown,
) {
  const input = automationRuleInput.parse(rawInput);
  if (!allowedPairs.has(`${input.trigger}:${input.action}`)) {
    throw new AppError(
      "AUTOMATION_PAIR_INVALID",
      "This trigger and action combination is not supported.",
      422,
    );
  }
  const sendsNotification = ["SEND_REMINDER", "ESCALATE", "SEND_DAILY_SUMMARY"].includes(
    input.action,
  );
  if (sendsNotification && !input.notificationTemplateId) {
    throw new AppError(
      "NOTIFICATION_TEMPLATE_REQUIRED",
      "This automation requires an approved notification template.",
      422,
    );
  }
  return withTenant(principal.tenantId, async (transaction) => {
    if (input.notificationTemplateId) {
      const template = await transaction.notificationTemplate.findFirst({
        where: {
          id: input.notificationTemplateId,
          tenantId: principal.tenantId,
          state: "APPROVED",
        },
      });
      if (!template) {
        throw new AppError(
          "NOTIFICATION_TEMPLATE_NOT_APPROVED",
          "Select an approved notification template.",
          422,
        );
      }
    }
    const rule = await transaction.automationRule.create({
      data: {
        tenantId: principal.tenantId,
        name: input.name,
        trigger: input.trigger,
        action: input.action,
        enabled: input.enabled,
        config: json(input.config),
        notificationTemplateId: input.notificationTemplateId,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "automation_rule.created",
        entityType: "AutomationRule",
        entityId: rule.id,
        source: "USER",
        metadata: { trigger: rule.trigger, action: rule.action, enabled: rule.enabled },
      },
    });
    return { id: rule.id, version: rule.version };
  });
}

async function loadAutomationFacts(
  transaction: TenantTransaction,
  tenantId: string,
): Promise<AutomationTaskFact[]> {
  const tasks = await transaction.taskInstance.findMany({
    where: {
      tenantId,
      workflowInstance: { state: { in: ["ACTIVE", "PAUSED"] } },
    },
    include: {
      assignments: { select: { id: true } },
      workflowInstance: {
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              startDate: true,
              departmentId: true,
              locationId: true,
            },
          },
        },
      },
    },
  });
  return tasks.map((task) => ({
    id: task.id,
    employeeId: task.workflowInstance.employee.id,
    employeeName: `${task.workflowInstance.employee.firstName} ${task.workflowInstance.employee.lastName}`,
    title: task.title,
    ownerRole: task.ownerRole,
    departmentId: task.workflowInstance.employee.departmentId,
    locationId: task.workflowInstance.employee.locationId,
    state: task.state,
    dueDate: task.dueDate.toISOString().slice(0, 10),
    startDate: task.workflowInstance.employee.startDate.toISOString().slice(0, 10),
    blocking: task.blocking,
    assigned: task.assignments.length > 0,
  }));
}

export async function previewAutomationRule(
  principal: Principal,
  ruleId: string,
  now = new Date(),
) {
  return withTenant(principal.tenantId, async (transaction) => {
    const [rule, facts] = await Promise.all([
      transaction.automationRule.findFirst({
        where: { id: ruleId, tenantId: principal.tenantId },
      }),
      loadAutomationFacts(transaction, principal.tenantId),
    ]);
    if (!rule) throw new AppError("AUTOMATION_RULE_NOT_FOUND", "The automation rule was not found.", 404);
    const actions = evaluateAutomationRule({
      rule: {
        id: rule.id,
        trigger: rule.trigger,
        action: rule.action,
        enabled: true,
        config: rule.config as Record<string, unknown>,
      },
      tasks: facts,
      now,
    });
    return {
      rule: { id: rule.id, name: rule.name, trigger: rule.trigger, action: rule.action },
      evaluatedAt: now.toISOString(),
      matches: actions.length,
      actions: actions.slice(0, 100),
      truncated: actions.length > 100,
    };
  });
}

async function operationalRecipients(
  transaction: TenantTransaction,
  tenantId: string,
): Promise<string[]> {
  const memberships = await transaction.membership.findMany({
    where: {
      tenantId,
      roles: { some: { role: { key: { in: ["HR_ADMIN", "MANAGER"] } } } },
    },
    select: { userId: true },
  });
  return [...new Set(memberships.map(({ userId }) => userId))];
}

function runBucket(trigger: string, now: Date): string {
  if (trigger === "DAILY_SUMMARY") return now.toISOString().slice(0, 10);
  return now.toISOString().slice(0, 13);
}

export async function runTenantAutomations(tenantId: string, now = new Date()) {
  if (process.env.CATALYST_AUTOMATION_DISABLED === "true") {
    return { tenantId, skipped: "GLOBAL_KILL_SWITCH" };
  }
  return withTenant(tenantId, async (transaction) => {
    const tenant = await transaction.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { operationsAutopilotEnabled: true },
    });
    if (!tenant.operationsAutopilotEnabled) return { tenantId, skipped: "TENANT_DISABLED" };
    const [rules, facts, recipientUserIds] = await Promise.all([
      transaction.automationRule.findMany({
        where: { tenantId, enabled: true },
        include: { notificationTemplate: true },
      }),
      loadAutomationFacts(transaction, tenantId),
      operationalRecipients(transaction, tenantId),
    ]);
    let createdDeliveries = 0;
    let createdAssignments = 0;
    let matchedActions = 0;

    for (const rule of rules) {
      const idempotencyKey = `${rule.id}:${runBucket(rule.trigger, now)}`;
      const existing = await transaction.automationRun.findUnique({
        where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
      });
      if (existing) continue;
      const run = await transaction.automationRun.create({
        data: {
          tenantId,
          ruleId: rule.id,
          trigger: rule.trigger,
          idempotencyKey,
          scheduledAt: now,
          input: { factCount: facts.length },
        },
      });
      const proposals = evaluateAutomationRule({
        rule: {
          id: rule.id,
          trigger: rule.trigger,
          action: rule.action,
          enabled: rule.enabled,
          config: rule.config as Record<string, unknown>,
        },
        tasks: facts,
        now,
      });
      matchedActions += proposals.length;

      for (const proposal of proposals) {
        if (proposal.action === "ASSIGN_ROLE" && proposal.taskId) {
          const roleKey = String(proposal.payload.roleKey ?? "");
          if (roleKey) {
            const exists = await transaction.taskAssignment.findFirst({
              where: { tenantId, taskId: proposal.taskId, roleKey },
            });
            if (!exists) {
              await transaction.taskAssignment.create({
                data: { tenantId, taskId: proposal.taskId, roleKey },
              });
              createdAssignments += 1;
            }
          }
          continue;
        }
        if (!rule.notificationTemplate || rule.notificationTemplate.state !== "APPROVED") {
          continue;
        }
        const recipients =
          proposal.action === "SEND_REMINDER" && proposal.employeeId
            ? [{ employeeId: proposal.employeeId, recipientUserId: null as string | null }]
            : recipientUserIds.map((recipientUserId) => ({
                employeeId: null as string | null,
                recipientUserId,
              }));
        for (const recipient of recipients) {
          const recipientKey = recipient.employeeId ?? recipient.recipientUserId ?? "missing";
          const dedupeKey = `${proposal.dedupeKey}:${recipientKey}`;
          const exists = await transaction.notificationDelivery.findUnique({
            where: { tenantId_dedupeKey: { tenantId, dedupeKey } },
          });
          if (exists) continue;
          await transaction.notificationDelivery.create({
            data: {
              tenantId,
              ruleId: rule.id,
              runId: run.id,
              templateId: rule.notificationTemplate.id,
              employeeId: recipient.employeeId,
              recipientUserId: recipient.recipientUserId,
              taskId: proposal.taskId,
              dedupeKey,
              nextAttemptAt: now,
            },
          });
          createdDeliveries += 1;
        }
      }
      await transaction.automationRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCEEDED",
          completedAt: new Date(),
          output: {
            matches: proposals.length,
            deliveriesCreated: createdDeliveries,
            assignmentsCreated: createdAssignments,
          },
        },
      });
      await transaction.auditEvent.create({
        data: {
          tenantId,
          eventType: "automation.run.completed",
          entityType: "AutomationRun",
          entityId: run.id,
          source: "SYSTEM",
          metadata: {
            ruleId: rule.id,
            matches: proposals.length,
          },
        },
      });
    }
    return { tenantId, rules: rules.length, matchedActions, createdDeliveries, createdAssignments };
  });
}

function hourInTimezone(now: Date, timezone: string): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function errorCode(error: unknown): string {
  if (error instanceof Error) {
    if (/rate/i.test(error.message)) return "PROVIDER_RATE_LIMIT";
    if (/auth|api key|unauthorized/i.test(error.message)) return "PROVIDER_AUTH";
  }
  return "PROVIDER_ERROR";
}

export async function processTenantDeliveries(tenantId: string, now = new Date()) {
  if (process.env.CATALYST_AUTOMATION_DISABLED === "true") {
    return { tenantId, skipped: "GLOBAL_KILL_SWITCH" };
  }
  const loaded = await withTenant(tenantId, async (transaction) => {
    const tenant = await transaction.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true, timezone: true, operationsAutopilotEnabled: true },
    });
    if (!tenant.operationsAutopilotEnabled) {
      return {
        tenant,
        deliveries: [],
        users: [],
        summary: { openTasks: 0, blockers: 0 },
      };
    }
    await transaction.notificationDelivery.updateMany({
      where: {
        tenantId,
        state: { in: ["PENDING", "FAILED"] },
        task: { state: { in: ["COMPLETED", "SKIPPED", "CANCELLED"] } },
      },
      data: { state: "CANCELLED", lastErrorCode: "TASK_TERMINAL" },
    });
    const deliveries = await transaction.notificationDelivery.findMany({
      where: {
        tenantId,
        state: { in: ["PENDING", "FAILED"] },
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      include: {
        template: true,
        employee: true,
        task: { include: { workflowInstance: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    });
    const userIds = deliveries
      .map(({ recipientUserId }) => recipientUserId)
      .filter((value): value is string => Boolean(value));
    const [users, openTasks, blockers] = await Promise.all([
      userIds.length
        ? transaction.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, email: true, displayName: true },
          })
        : Promise.resolve([]),
      transaction.taskInstance.count({
        where: {
          tenantId,
          state: { notIn: ["COMPLETED", "SKIPPED", "CANCELLED"] },
        },
      }),
      transaction.taskInstance.count({
        where: {
          tenantId,
          blocking: true,
          state: { notIn: ["COMPLETED", "SKIPPED", "CANCELLED"] },
        },
      }),
    ]);
    return { tenant, deliveries, users, summary: { openTasks, blockers } };
  });
  if (!loaded.deliveries.length) return { tenantId, processed: 0, sent: 0, failed: 0 };
  const hour = hourInTimezone(now, loaded.tenant.timezone);
  if (hour >= 21 || hour < 8) {
    return { tenantId, processed: 0, sent: 0, failed: 0, skipped: "QUIET_HOURS" };
  }
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    throw new AppError(
      "EMAIL_PROVIDER_NOT_CONFIGURED",
      "Transactional email is not configured.",
      503,
    );
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const users = new Map((loaded.users ?? []).map((user) => [user.id, user]));
  let sent = 0;
  let failed = 0;

  for (const delivery of loaded.deliveries) {
    const user = delivery.recipientUserId ? users.get(delivery.recipientUserId) : null;
    const recipient = delivery.employee?.personalEmail ?? user?.email;
    if (!recipient) {
      await withTenant(tenantId, (transaction) =>
        transaction.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            state: "DEAD_LETTER",
            attempts: { increment: 1 },
            lastErrorCode: "MISSING_RECIPIENT",
          },
        }),
      );
      failed += 1;
      continue;
    }
    const employeeName = delivery.employee
      ? `${delivery.employee.preferredName ?? delivery.employee.firstName} ${delivery.employee.lastName}`
      : user?.displayName ?? "PeopleFlow administrator";
    const values = {
      employeeName,
      taskTitle: delivery.task?.title ?? "Onboarding update",
      dueDate: delivery.task?.dueDate.toISOString().slice(0, 10) ?? "",
      startDate: delivery.task?.workflowInstance.startDateAnchor.toISOString().slice(0, 10) ?? "",
      portalUrl: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/employee`,
      openTasks: loaded.summary.openTasks,
      blockers: loaded.summary.blockers,
      organizationName: loaded.tenant.name,
    };
    try {
      const subject = renderApprovedTemplate(delivery.template.subjectTemplate, values);
      const body = renderApprovedTemplate(delivery.template.bodyTemplate, values);
      const result = await resend.emails.send(
        {
          from: process.env.RESEND_FROM_EMAIL,
          to: recipient,
          subject,
          text: body,
          html: `<p>${escapeHtml(body).replaceAll("\n", "<br />")}</p>`,
        },
        { idempotencyKey: delivery.dedupeKey.slice(0, 256) },
      );
      if (result.error) throw new Error(result.error.message);
      await withTenant(tenantId, async (transaction) => {
        await transaction.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            state: "SENT",
            providerMessageId: result.data?.id,
            attempts: { increment: 1 },
            sentAt: new Date(),
            nextAttemptAt: null,
            lastErrorCode: null,
          },
        });
        await transaction.auditEvent.create({
          data: {
            tenantId,
            eventType: "notification.sent",
            entityType: "NotificationDelivery",
            entityId: delivery.id,
            source: "SYSTEM",
            metadata: { channel: delivery.channel, templateId: delivery.templateId },
          },
        });
      });
      sent += 1;
    } catch (error) {
      const attempt = delivery.attempts + 1;
      const dead = attempt >= 5;
      await withTenant(tenantId, async (transaction) => {
        await transaction.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            state: dead ? "DEAD_LETTER" : "FAILED",
            attempts: attempt,
            lastErrorCode: errorCode(error),
            nextAttemptAt: dead
              ? null
              : new Date(now.valueOf() + retryDelaySeconds(attempt) * 1000),
          },
        });
        if (dead) {
          await transaction.auditEvent.create({
            data: {
              tenantId,
              eventType: "notification.dead_lettered",
              entityType: "NotificationDelivery",
              entityId: delivery.id,
              source: "SYSTEM",
              metadata: { errorCode: errorCode(error), attempts: attempt },
            },
          });
        }
      });
      failed += 1;
    }
  }
  return { tenantId, processed: loaded.deliveries.length, sent, failed };
}

export async function listAutomationTenantIds(): Promise<string[]> {
  const tenants = await database.tenant.findMany({
    where: { operationsAutopilotEnabled: true },
    select: { id: true },
  });
  return tenants.map(({ id }) => id);
}

export async function reconcileTenantDependencies(tenantId: string) {
  return withTenant(tenantId, async (transaction) => {
    const blocked = await transaction.taskInstance.findMany({
      where: { tenantId, state: "BLOCKED" },
      include: {
        prerequisites: {
          include: {
            prerequisite: { select: { state: true } },
          },
        },
      },
      take: 500,
    });
    let unlocked = 0;
    for (const task of blocked) {
      if (
        !task.prerequisites.length ||
        !task.prerequisites.every(({ prerequisite }) =>
          ["COMPLETED", "SKIPPED"].includes(prerequisite.state),
        )
      ) {
        continue;
      }
      const result = await transaction.taskInstance.updateMany({
        where: {
          id: task.id,
          tenantId,
          state: "BLOCKED",
          version: task.version,
        },
        data: { state: "READY", version: { increment: 1 } },
      });
      if (!result.count) continue;
      unlocked += 1;
      await transaction.auditEvent.create({
        data: {
          tenantId,
          eventType: "task.dependencies.reconciled",
          entityType: "TaskInstance",
          entityId: task.id,
          source: "SYSTEM",
          previous: { state: "BLOCKED", version: task.version },
          next: { state: "READY", version: task.version + 1 },
        },
      });
    }
    return { tenantId, examined: blocked.length, unlocked };
  });
}

export async function purgeExpiredAITranscripts(now = new Date()) {
  const tenantIds = (
    await database.tenant.findMany({
      select: { id: true },
    })
  ).map(({ id }) => id);
  let deleted = 0;
  for (const tenantId of tenantIds) {
    deleted += await withTenant(tenantId, async (transaction) => {
      const conversations = await transaction.aIConversation.findMany({
        where: { tenantId, expiresAt: { lte: now } },
        select: { id: true },
      });
      for (const conversation of conversations) {
        const interactions = await transaction.aIInteraction.findMany({
          where: { tenantId, conversationId: conversation.id },
          select: { id: true },
        });
        const interactionIds = interactions.map(({ id }) => id);
        if (interactionIds.length) {
          await transaction.aIInteractionCitation.deleteMany({
            where: { tenantId, interactionId: { in: interactionIds } },
          });
          await transaction.aIActionProposal.deleteMany({
            where: { tenantId, interactionId: { in: interactionIds } },
          });
          await transaction.employeeHelpRequest.updateMany({
            where: { tenantId, interactionId: { in: interactionIds } },
            data: { interactionId: null },
          });
          await transaction.aIInteraction.deleteMany({
            where: { tenantId, id: { in: interactionIds } },
          });
        }
        await transaction.aIConversation.delete({ where: { id: conversation.id } });
      }
      return conversations.length;
    });
  }
  return { deletedConversations: deleted };
}
