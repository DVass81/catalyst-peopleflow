export const CONCIERGE_TOOL_NAMES = [
  "get_my_onboarding_status",
  "list_my_tasks",
  "get_task_details",
  "search_employee_policies",
  "get_hr_contacts",
] as const;

export type ConciergeToolName = (typeof CONCIERGE_TOOL_NAMES)[number];

export type ConciergeActionType =
  | "OPEN_TASK"
  | "START_TASK"
  | "ACKNOWLEDGE_REMINDER"
  | "REQUEST_HELP"
  | "REQUEST_REASSIGNMENT";

export interface ConciergeCitation {
  id: string;
  sourceType: "POLICY" | "WORKFLOW";
  title: string;
  excerpt: string;
  href: string;
}

export interface ConciergeAction {
  type: ConciergeActionType;
  label: string;
  taskId: string | null;
  notificationId: string | null;
  subject: string | null;
  reason: string | null;
}

export interface ConciergeEscalation {
  required: boolean;
  reason: string;
  suggestedRole: "HR_ADMIN" | "MANAGER" | "SAFETY_ADMIN" | "IT_ADMIN";
}

export interface ConciergeResponse {
  answer: string;
  citations: ConciergeCitation[];
  actions: ConciergeAction[];
  escalation: ConciergeEscalation | null;
}

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AIProviderResult {
  provider: string;
  model: string;
  promptVersion: string;
  response: ConciergeResponse;
  usage: ProviderUsage;
  latencyMs: number;
}

export interface ConciergeRequest {
  question: string;
  conversationId: string;
  safetyIdentifier: string;
  toolExecutor: ConciergeToolExecutor;
}

export interface ConciergeToolExecutor {
  execute(name: ConciergeToolName, input: Record<string, unknown>): Promise<unknown>;
}

export interface AIProvider {
  respond(request: ConciergeRequest): Promise<AIProviderResult>;
}

export interface PolicyChunkCandidate {
  id: string;
  title: string;
  content: string;
  href: string;
}

export interface TaskToolResult {
  id: string;
  title: string;
  stage: string;
  state: string;
  dueDate: string;
  blocking: boolean;
  employeeVisible: boolean;
  version: number;
}
