import type {
  AIProvider,
  AIProviderResult,
  ConciergeCitation,
  ConciergeRequest,
  ConciergeResponse,
  PolicyChunkCandidate,
  TaskToolResult,
} from "./contracts";
import { rankPolicyChunks, refusalResponse } from "./safety";

type WorkflowStatus = {
  readiness?: number;
  designation?: string;
  startDate?: string;
  citations?: ConciergeCitation[];
};

export class DeterministicConciergeProvider implements AIProvider {
  async respond(request: ConciergeRequest): Promise<AIProviderResult> {
    const startedAt = Date.now();
    const [workflow, tasksValue, policyValue] = await Promise.all([
      request.toolExecutor.execute("get_my_onboarding_status", {}),
      request.toolExecutor.execute("list_my_tasks", { state: null }),
      request.toolExecutor.execute("search_employee_policies", { query: request.question }),
    ]);
    const status = workflow as WorkflowStatus;
    const tasks = tasksValue as TaskToolResult[];
    const policies = rankPolicyChunks(request.question, policyValue as PolicyChunkCandidate[]);
    let response: ConciergeResponse;

    if (policies.length) {
      const primary = policies[0]!;
      response = {
        answer: primary.content.length > 420 ? `${primary.content.slice(0, 417)}…` : primary.content,
        citations: policies.map((policy) => ({
          id: policy.id,
          sourceType: "POLICY",
          title: policy.title,
          excerpt: policy.content.slice(0, 220),
          href: policy.href,
        })),
        actions: [],
        escalation: null,
      };
    } else if (/\b(task|due|deadline|status|ready|start|onboarding)\b/i.test(request.question)) {
      const actionable = tasks.find((task) => task.employeeVisible && task.state === "READY");
      response = {
        answer: `Your onboarding is ${status.readiness ?? 0}% complete and currently ${String(status.designation ?? "in progress").toLowerCase().replaceAll("_", " ")}. You have ${tasks.filter((task) => !["COMPLETED", "SKIPPED", "CANCELLED"].includes(task.state)).length} open task(s).`,
        citations: status.citations ?? [],
        actions: actionable
          ? [
              {
                type: "START_TASK",
                label: `Start: ${actionable.title}`,
                taskId: actionable.id,
                notificationId: null,
                subject: null,
                reason: null,
              },
            ]
          : [],
        escalation: null,
      };
    } else {
      response = refusalResponse("No approved policy or workflow fact supports this answer.");
    }

    return {
      provider: "deterministic",
      model: "grounded-demo-v1",
      promptVersion: "concierge-v1.0.0",
      response,
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: Date.now() - startedAt,
    };
  }
}
