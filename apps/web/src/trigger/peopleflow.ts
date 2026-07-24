import { schedules } from "@trigger.dev/sdk";
import {
  listAutomationTenantIds,
  processTenantDeliveries,
  purgeExpiredAITranscripts,
  reconcileTenantDependencies,
  runTenantAutomations,
} from "@/lib/automation-service";

export const peopleFlowAutomationCycle = schedules.task({
  id: "peopleflow-automation-cycle",
  cron: "0 * * * *",
  ttl: "50m",
  run: async ({ timestamp }) => {
    const tenantIds = await listAutomationTenantIds();
    const results = [];
    for (const tenantId of tenantIds) {
      const dependencies = await reconcileTenantDependencies(tenantId);
      const automations = await runTenantAutomations(tenantId, timestamp);
      results.push({ tenantId, dependencies, automations });
    }
    return { tenants: tenantIds.length, results };
  },
});

export const peopleFlowDeliveryCycle = schedules.task({
  id: "peopleflow-notification-delivery",
  cron: "*/10 * * * *",
  ttl: "9m",
  run: async ({ timestamp }) => {
    const tenantIds = await listAutomationTenantIds();
    const results = [];
    for (const tenantId of tenantIds) {
      results.push(await processTenantDeliveries(tenantId, timestamp));
    }
    return { tenants: tenantIds.length, results };
  },
});

export const peopleFlowTranscriptRetention = schedules.task({
  id: "peopleflow-ai-transcript-retention",
  cron: "30 3 * * *",
  ttl: "2h",
  run: async ({ timestamp }) => purgeExpiredAITranscripts(timestamp),
});
