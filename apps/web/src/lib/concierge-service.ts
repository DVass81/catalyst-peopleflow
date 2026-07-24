import "server-only";

import { createHmac } from "node:crypto";
import {
  DeterministicConciergeProvider,
  OpenAIResponsesProvider,
  classifyRestrictedTopic,
  policyEvidenceConflicts,
  isPolicyAudienceAuthorized,
  rankPolicyChunks,
  redactSensitiveText,
  refusalResponse,
  validateGroundedResponse,
  type AIProvider,
  type AIProviderResult,
  type ConciergeAction,
  type ConciergeCitation,
  type ConciergeResponse,
  type ConciergeToolExecutor,
  type ConciergeToolName,
  type PolicyChunkCandidate,
  type TaskToolResult,
} from "@catalyst/ai";
import { Prisma, withTenant } from "@catalyst/database";
import { z } from "zod";
import { AppError } from "./errors";
import type { EmployeePrincipal } from "./principal";
import { summarizeReadiness } from "./readiness";

const conciergeInput = z.object({
  question: z.string().trim().min(2).max(1000),
  conversationId: z.uuid().optional(),
});

type LoadedContext = Awaited<ReturnType<typeof loadContext>>;

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function createProvider(): AIProvider {
  const configured = process.env.CATALYST_AI_PROVIDER?.toLowerCase();
  if (configured === "deterministic") {
    if (process.env.NODE_ENV === "production") {
      throw new AppError(
        "AI_PROVIDER_INVALID",
        "The deterministic concierge provider cannot run in production.",
        503,
      );
    }
    return new DeterministicConciergeProvider();
  }
  if (!process.env.OPENAI_API_KEY) {
    throw new AppError(
      "AI_PROVIDER_NOT_CONFIGURED",
      "The employee concierge is not configured.",
      503,
    );
  }
  return new OpenAIResponsesProvider(
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_CONCIERGE_MODEL || "gpt-5.6-sol",
    process.env.OPENAI_CONCIERGE_PROMPT_VERSION || "concierge-v1.0.0",
  );
}

function safetyIdentifier(principal: EmployeePrincipal): string {
  const secret =
    process.env.AI_SAFETY_IDENTIFIER_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    (process.env.NODE_ENV !== "production" ? "catalyst-development-only" : "");
  if (!secret) {
    throw new AppError(
      "AI_SAFETY_NOT_CONFIGURED",
      "The concierge safety identifier is not configured.",
      503,
    );
  }
  return createHmac("sha256", secret)
    .update(`${principal.tenantId}:${principal.actorUserId}`)
    .digest("hex");
}

async function loadContext(
  principal: EmployeePrincipal,
  input: z.infer<typeof conciergeInput>,
) {
  return withTenant(principal.tenantId, async (transaction) => {
    const tenant = await transaction.tenant.findUniqueOrThrow({
      where: { id: principal.tenantId },
      select: {
        id: true,
        name: true,
        conciergeEnabled: true,
        safeActionsEnabled: true,
        aiMonthlyTokenBudget: true,
        aiTranscriptRetentionDays: true,
      },
    });
    if (process.env.CATALYST_AI_DISABLED === "true" || !tenant.conciergeEnabled) {
      throw new AppError(
        "CONCIERGE_DISABLED",
        "The employee concierge is not enabled for this organization.",
        503,
      );
    }

    const oneMinuteAgo = new Date(Date.now() - 60_000);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [recentRequests, monthlyUsage, employee] = await Promise.all([
      transaction.aIInteraction.count({
        where: {
          tenantId: principal.tenantId,
          employeeId: principal.employeeId,
          createdAt: { gte: oneMinuteAgo },
        },
      }),
      transaction.aIInteraction.aggregate({
        where: { tenantId: principal.tenantId, createdAt: { gte: monthStart } },
        _sum: { inputTokens: true, outputTokens: true },
      }),
      transaction.employee.findFirst({
        where: { id: principal.employeeId, tenantId: principal.tenantId, deletedAt: null },
        include: {
          department: true,
          location: true,
          workflows: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              tasks: {
                orderBy: [{ dueDate: "asc" }, { title: "asc" }],
              },
            },
          },
        },
      }),
    ]);
    if (recentRequests >= 10) {
      throw new AppError(
        "CONCIERGE_RATE_LIMITED",
        "The concierge request limit was reached. Try again in a minute.",
        429,
      );
    }
    const usedTokens =
      (monthlyUsage._sum.inputTokens ?? 0) + (monthlyUsage._sum.outputTokens ?? 0);
    if (usedTokens >= tenant.aiMonthlyTokenBudget) {
      throw new AppError(
        "AI_BUDGET_REACHED",
        "This organization’s monthly concierge budget has been reached.",
        429,
      );
    }
    if (!employee) {
      throw new AppError("EMPLOYEE_NOT_FOUND", "Employee portal record was not found.", 404);
    }

    let conversation;
    if (input.conversationId) {
      conversation = await transaction.aIConversation.findFirst({
        where: {
          id: input.conversationId,
          tenantId: principal.tenantId,
          employeeId: principal.employeeId,
          portalAccessId: principal.portalAccessId,
          expiresAt: { gt: new Date() },
        },
      });
      if (!conversation) {
        throw new AppError(
          "CONVERSATION_NOT_FOUND",
          "This concierge conversation is unavailable.",
          404,
        );
      }
    } else {
      const expiresAt = new Date(
        Date.now() + tenant.aiTranscriptRetentionDays * 86_400_000,
      );
      conversation = await transaction.aIConversation.create({
        data: {
          tenantId: principal.tenantId,
          employeeId: principal.employeeId,
          portalAccessId: principal.portalAccessId,
          title: redactSensitiveText(input.question).slice(0, 80),
          expiresAt,
        },
      });
    }

    const publishedVersions = await transaction.knowledgeDocumentVersion.findMany({
      where: {
        tenantId: principal.tenantId,
        state: "PUBLISHED",
        scanState: "CLEAN",
        document: { retiredAt: null, employeeVisible: true },
      },
      include: {
        document: true,
        chunks: { orderBy: { ordinal: "asc" }, take: 100 },
      },
      orderBy: { publishedAt: "desc" },
      take: 50,
    });
    const notifications = await transaction.notificationDelivery.findMany({
      where: {
        tenantId: principal.tenantId,
        employeeId: principal.employeeId,
        state: "SENT",
        acknowledgedAt: null,
      },
      select: {
        id: true,
        sentAt: true,
        task: {
          select: {
            id: true,
            title: true,
            employeeVisible: true,
          },
        },
      },
      orderBy: { sentAt: "desc" },
      take: 20,
    });
    const policyChunks: PolicyChunkCandidate[] = publishedVersions
      .filter((version) =>
        isPolicyAudienceAuthorized(
          {
            tenantId: principal.tenantId,
            departmentId: employee.departmentId,
            locationId: employee.locationId,
            roleKeys: ["EMPLOYEE"],
          },
          {
            tenantId: version.document.tenantId,
            employeeVisible: version.document.employeeVisible,
            versionState: version.state,
            scanState: version.scanState,
            departmentIds: version.document.audienceDepartmentIds,
            locationIds: version.document.audienceLocationIds,
            roleKeys: version.document.audienceRoleKeys,
          },
        ),
      )
      .flatMap((version) =>
        version.chunks.map((chunk) => ({
          id: chunk.id,
          title: `${version.document.title} · v${version.version}`,
          content: chunk.content,
          href: `/employee#source-${chunk.id}`,
        })),
      );
    const workflow = employee.workflows[0] ?? null;
    const readiness = workflow ? summarizeReadiness(workflow.tasks) : null;
    return {
      tenant,
      employee: {
        id: employee.id,
        name: `${employee.preferredName ?? employee.firstName} ${employee.lastName}`,
        firstName: employee.preferredName ?? employee.firstName,
        startDate: employee.startDate.toISOString().slice(0, 10),
        department: employee.department.name,
        location: employee.location.name,
        managerName: employee.managerName,
      },
      conversation,
      workflow,
      readiness,
      policyChunks,
      notifications,
    };
  });
}

function workflowCitation(context: LoadedContext): ConciergeCitation | null {
  if (!context.workflow || !context.readiness) return null;
  return {
    id: `workflow:${context.workflow.id}`,
    sourceType: "WORKFLOW",
    title: "My onboarding",
    excerpt: `${context.readiness.readiness}% complete · ${context.readiness.designation.toLowerCase().replaceAll("_", " ")}`,
    href: "/employee#readiness",
  };
}

function taskResult(task: NonNullable<LoadedContext["workflow"]>["tasks"][number]): TaskToolResult & {
  citation: ConciergeCitation;
} {
  return {
    id: task.id,
    title: task.title,
    stage: task.stage,
    state: task.state,
    dueDate: task.dueDate.toISOString().slice(0, 10),
    blocking: task.blocking,
    employeeVisible: task.employeeVisible,
    version: task.version,
    citation: {
      id: `task:${task.id}`,
      sourceType: "WORKFLOW",
      title: task.title,
      excerpt: `${task.state.toLowerCase().replaceAll("_", " ")} · due ${task.dueDate.toISOString().slice(0, 10)}`,
      href: `/employee#task-${task.id}`,
    },
  };
}

function authorizedCitations(context: LoadedContext): ConciergeCitation[] {
  const workflow = workflowCitation(context);
  return [
    ...(workflow ? [workflow] : []),
    ...(context.workflow?.tasks.filter((task) => task.employeeVisible).map((task) => taskResult(task).citation) ?? []),
    ...context.policyChunks.map((chunk) => ({
      id: chunk.id,
      sourceType: "POLICY" as const,
      title: chunk.title,
      excerpt: chunk.content.slice(0, 220),
      href: chunk.href,
    })),
  ];
}

function createToolExecutor(context: LoadedContext): ConciergeToolExecutor {
  return {
    async execute(name: ConciergeToolName, input: Record<string, unknown>) {
      if (name === "get_my_onboarding_status") {
        return {
          employee: {
            firstName: context.employee.firstName,
            startDate: context.employee.startDate,
            department: context.employee.department,
            location: context.employee.location,
          },
          workflowState: context.workflow?.state ?? null,
          readiness: context.readiness?.readiness ?? 0,
          designation: context.readiness?.designation ?? "IN_PROGRESS",
          blockers: context.readiness?.blockers ?? 0,
          reminders: context.notifications
            .filter(({ task }) => !task || task.employeeVisible)
            .map((notification) => ({
              id: notification.id,
              sentAt: notification.sentAt?.toISOString() ?? null,
              taskId: notification.task?.id ?? null,
              taskTitle: notification.task?.title ?? "Onboarding reminder",
            })),
          citation: workflowCitation(context),
          citations: workflowCitation(context) ? [workflowCitation(context)] : [],
        };
      }
      if (name === "list_my_tasks") {
        const requestedState = typeof input.state === "string" ? input.state : null;
        return (
          context.workflow?.tasks
            .filter((task) => task.employeeVisible)
            .filter((task) => !requestedState || task.state === requestedState)
            .map(taskResult) ?? []
        );
      }
      if (name === "get_task_details") {
        const taskId = typeof input.taskId === "string" ? input.taskId : "";
        const task = context.workflow?.tasks.find(
          (candidate) => candidate.id === taskId && candidate.employeeVisible,
        );
        return task ? taskResult(task) : { found: false };
      }
      if (name === "search_employee_policies") {
        const query = typeof input.query === "string" ? input.query : "";
        return rankPolicyChunks(query, context.policyChunks, 5);
      }
      return {
        managerName: context.employee.managerName,
        primaryRole: "HR_ADMIN",
        action: "Use the Ask HR action when an approved source does not answer the question.",
      };
    },
  };
}

function filterActions(
  actions: ConciergeAction[],
  context: LoadedContext,
): ConciergeAction[] {
  if (!context.tenant.safeActionsEnabled) return [];
  return actions.filter((action) => {
    if (action.type === "REQUEST_HELP") return true;
    if (action.type === "REQUEST_REASSIGNMENT") {
      return Boolean(
        action.taskId &&
          context.workflow?.tasks.some(
            (task) => task.id === action.taskId && task.employeeVisible,
          ),
      );
    }
    if (action.type === "OPEN_TASK") {
      return Boolean(
        action.taskId &&
          context.workflow?.tasks.some(
            (task) => task.id === action.taskId && task.employeeVisible,
          ),
      );
    }
    if (action.type === "START_TASK") {
      return Boolean(
        action.taskId &&
          context.workflow?.tasks.some(
            (task) =>
              task.id === action.taskId &&
              task.employeeVisible &&
              task.state === "READY",
          ),
      );
    }
    if (action.type === "ACKNOWLEDGE_REMINDER") {
      return Boolean(
        action.notificationId &&
          context.notifications.some(
            (notification) =>
              notification.id === action.notificationId &&
              (!notification.task || notification.task.employeeVisible),
          ),
      );
    }
    return false;
  });
}

function costMicros(usage: { inputTokens: number; outputTokens: number }): number {
  const inputRate = Number(process.env.OPENAI_INPUT_COST_PER_MILLION_MICROS ?? "0");
  const outputRate = Number(process.env.OPENAI_OUTPUT_COST_PER_MILLION_MICROS ?? "0");
  if (!Number.isFinite(inputRate) || !Number.isFinite(outputRate)) return 0;
  return Math.round(
    (usage.inputTokens * inputRate + usage.outputTokens * outputRate) / 1_000_000,
  );
}

function outcome(response: ConciergeResponse): "ANSWERED" | "REFUSED" | "ESCALATED" {
  if (response.escalation?.required) {
    return response.citations.length ? "ESCALATED" : "REFUSED";
  }
  return "ANSWERED";
}

export async function createConciergeResponse(
  principal: EmployeePrincipal,
  rawInput: unknown,
) {
  const input = conciergeInput.parse(rawInput);
  const context = await loadContext(principal, input);
  const redactedQuestion = redactSensitiveText(input.question);
  const restricted = classifyRestrictedTopic(input.question);
  const evidenceConflict = policyEvidenceConflicts(input.question, context.policyChunks);
  let result: AIProviderResult;
  let providerFailed = false;
  let providerErrorCode: string | null = null;

  if (restricted || evidenceConflict) {
    result = {
      provider: "catalyst-policy-engine",
      model: "deterministic-refusal-v1",
      promptVersion: "concierge-v1.0.0",
      response: refusalResponse(
        evidenceConflict
          ? "Authorized policy sources contain conflicting concrete instructions."
          : `This question is in the restricted ${restricted!.toLowerCase().replaceAll("_", " ")} category.`,
      ),
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: 0,
    };
  } else {
    try {
      result = await createProvider().respond({
        question: redactedQuestion,
        conversationId: context.conversation.id,
        safetyIdentifier: safetyIdentifier(principal),
        toolExecutor: createToolExecutor(context),
      });
    } catch (error) {
      providerFailed = true;
      providerErrorCode =
        error instanceof DOMException && error.name === "TimeoutError"
          ? "PROVIDER_TIMEOUT"
          : "PROVIDER_FAILURE";
      result = {
        provider: "openai",
        model: process.env.OPENAI_CONCIERGE_MODEL || "gpt-5.6-sol",
        promptVersion:
          process.env.OPENAI_CONCIERGE_PROMPT_VERSION || "concierge-v1.0.0",
        response: refusalResponse(
          "The concierge provider could not return a validated grounded answer.",
        ),
        usage: { inputTokens: 0, outputTokens: 0 },
        latencyMs: 0,
      };
    }
  }

  let response = validateGroundedResponse(result.response, authorizedCitations(context));
  response = { ...response, actions: filterActions(response.actions, context) };
  if (!response.escalation?.required && response.citations.length === 0) {
    response = refusalResponse("No approved policy source supports this answer.");
    response = { ...response, actions: filterActions(response.actions, context) };
  }

  return withTenant(principal.tenantId, async (transaction) => {
    const interaction = await transaction.aIInteraction.create({
      data: {
        tenantId: principal.tenantId,
        conversationId: context.conversation.id,
        employeeId: principal.employeeId,
        actorUserId: principal.actorUserId,
        provider: result.provider,
        model: result.model,
        promptVersion: result.promptVersion,
        questionRedacted: redactedQuestion,
        response: json(response),
        outcome: providerFailed ? "ERROR" : outcome(response),
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        costMicros: costMicros(result.usage),
        latencyMs: result.latencyMs,
      },
    });

    const authorizedPolicyIds = new Set(context.policyChunks.map(({ id }) => id));
    const policyCitations = response.citations.filter(
      (citation) =>
        citation.sourceType === "POLICY" && authorizedPolicyIds.has(citation.id),
    );
    if (policyCitations.length) {
      await transaction.aIInteractionCitation.createMany({
        data: policyCitations.map((citation, rank) => ({
          tenantId: principal.tenantId,
          interactionId: interaction.id,
          chunkId: citation.id,
          excerpt: citation.excerpt,
          rank,
        })),
      });
    }

    const proposals = [];
    for (const action of response.actions) {
      const task = action.taskId
        ? context.workflow?.tasks.find((candidate) => candidate.id === action.taskId)
        : null;
      const proposal = await transaction.aIActionProposal.create({
        data: {
          tenantId: principal.tenantId,
          interactionId: interaction.id,
          employeeId: principal.employeeId,
          type: action.type,
          label: action.label,
          payload: json({
            taskId: action.taskId,
            expectedVersion: task?.version ?? null,
            notificationId: action.notificationId,
            subject: action.subject,
            reason: action.reason,
          }),
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
      proposals.push({
        id: proposal.id,
        type: proposal.type,
        label: proposal.label,
        expiresAt: proposal.expiresAt.toISOString(),
        confirmRequired: true,
      });
    }

    await Promise.all([
      transaction.aIConversation.update({
        where: { id: context.conversation.id },
        data: { updatedAt: new Date() },
      }),
      transaction.auditEvent.create({
        data: {
          tenantId: principal.tenantId,
          actorUserId: principal.actorUserId,
          eventType: "ai.concierge.responded",
          entityType: "AIInteraction",
          entityId: interaction.id,
          source: "AI",
          metadata: {
            provider: result.provider,
            model: result.model,
            promptVersion: result.promptVersion,
            outcome: providerFailed ? "ERROR" : outcome(response),
            providerErrorCode,
            citationCount: response.citations.length,
            actionCount: proposals.length,
          },
        },
      }),
    ]);

    return {
      interactionId: interaction.id,
      conversationId: context.conversation.id,
      answer: response.answer,
      citations: response.citations,
      actions: proposals,
      escalation: response.escalation,
      meta: {
        provider: result.provider,
        model: result.model,
        grounded: response.citations.length > 0,
        latencyMs: result.latencyMs,
      },
    };
  });
}
