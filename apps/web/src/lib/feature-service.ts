import "server-only";

import { withTenant } from "@catalyst/database";
import { z } from "zod";
import type { Principal } from "./principal";

const featureInput = z.object({
  conciergeEnabled: z.boolean(),
  safeActionsEnabled: z.boolean(),
  operationsAutopilotEnabled: z.boolean(),
  recruitingIntelligenceEnabled: z.boolean(),
  recruitingSafeActionsEnabled: z.boolean(),
  aiMonthlyTokenBudget: z.number().int().min(10_000).max(100_000_000),
  aiTranscriptRetentionDays: z.number().int().min(1).max(365),
});

export async function getOrganizationFeatures(principal: Principal) {
  return withTenant(principal.tenantId, (transaction) =>
    transaction.tenant.findUniqueOrThrow({
      where: { id: principal.tenantId },
      select: {
        conciergeEnabled: true,
        safeActionsEnabled: true,
        operationsAutopilotEnabled: true,
        recruitingIntelligenceEnabled: true,
        recruitingSafeActionsEnabled: true,
        aiMonthlyTokenBudget: true,
        aiTranscriptRetentionDays: true,
      },
    }),
  );
}

export async function updateOrganizationFeatures(
  principal: Principal,
  rawInput: unknown,
) {
  const input = featureInput.parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    const previous = await transaction.tenant.findUniqueOrThrow({
      where: { id: principal.tenantId },
      select: {
        conciergeEnabled: true,
        safeActionsEnabled: true,
        operationsAutopilotEnabled: true,
        recruitingIntelligenceEnabled: true,
        recruitingSafeActionsEnabled: true,
        aiMonthlyTokenBudget: true,
        aiTranscriptRetentionDays: true,
      },
    });
    const updated = await transaction.tenant.update({
      where: { id: principal.tenantId },
      data: input,
      select: {
        conciergeEnabled: true,
        safeActionsEnabled: true,
        operationsAutopilotEnabled: true,
        recruitingIntelligenceEnabled: true,
        recruitingSafeActionsEnabled: true,
        aiMonthlyTokenBudget: true,
        aiTranscriptRetentionDays: true,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "organization.ai_features.updated",
        entityType: "Tenant",
        entityId: principal.tenantId,
        source: "USER",
        previous,
        next: updated,
      },
    });
    return updated;
  });
}
