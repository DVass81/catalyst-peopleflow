import type { JobRequisitionDraft } from "@catalyst/recruiting";

const PROMPT_VERSION = "job-architect-v1.0.0";

export interface JobArchitectRequest {
  title: string;
  departmentName: string;
  locationName: string;
  employmentType: string;
  context: string;
  safetyIdentifier: string;
}

export interface JobArchitectResult {
  provider: string;
  model: string;
  promptVersion: string;
  draft: JobRequisitionDraft;
  usage: { inputTokens: number; outputTokens: number };
  latencyMs: number;
}

export interface JobArchitectProvider {
  draft(request: JobArchitectRequest): Promise<JobArchitectResult>;
}

const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "departmentName",
    "locationName",
    "employmentType",
    "description",
    "criteria",
    "interviewQuestions",
    "warnings",
  ],
  properties: {
    title: { type: "string" },
    departmentName: { type: "string" },
    locationName: { type: "string" },
    employmentType: { type: "string" },
    description: { type: "string" },
    criteria: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "label", "description", "importance"],
        properties: {
          key: { type: "string" },
          label: { type: "string" },
          description: { type: "string" },
          importance: { type: "string", enum: ["REQUIRED", "PREFERRED"] },
        },
      },
    },
    interviewQuestions: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["criterionKey", "question", "evidenceAnchor"],
        properties: {
          criterionKey: { type: "string" },
          question: { type: "string" },
          evidenceAnchor: { type: "string" },
        },
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

export class OpenAIJobArchitectProvider implements JobArchitectProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model = "gpt-5.6-sol",
    private readonly endpoint = "https://api.openai.com/v1/responses",
  ) {
    if (!apiKey) throw new Error("OPENAI_API_KEY is required");
  }

  async draft(request: JobArchitectRequest): Promise<JobArchitectResult> {
    const startedAt = Date.now();
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        store: false,
        safety_identifier: request.safetyIdentifier,
        reasoning: { effort: "low" },
        instructions:
          "Create a job-related requisition draft for human review. Use observable responsibilities and evidence criteria. Do not use protected characteristics or proxies, employment gaps, personality, emotion, culture fit, school prestige, salary history, or inferred traits. Required criteria must be genuinely necessary; put nonessential criteria under preferred. Questions must map to one criterion and request specific work evidence. Never publish, rank, or make a candidate decision.",
        input: [{
          role: "user",
          content: [{ type: "input_text", text: JSON.stringify({
            title: request.title,
            departmentName: request.departmentName,
            locationName: request.locationName,
            employmentType: request.employmentType,
            approvedContext: request.context,
          }) }],
        }],
        text: {
          verbosity: "low",
          format: {
            type: "json_schema",
            name: "catalyst_job_architect_draft",
            strict: true,
            schema,
          },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const payload = await response.json() as {
      output_text?: string;
      output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(payload.error?.message ?? `OpenAI Responses API failed with ${response.status}`);
    }
    const output =
      payload.output_text ??
      payload.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
    if (!output) throw new Error("The AI provider returned no job draft");
    const draft = JSON.parse(output) as JobRequisitionDraft;
    if (
      !draft ||
      typeof draft.description !== "string" ||
      !Array.isArray(draft.criteria) ||
      !Array.isArray(draft.interviewQuestions) ||
      !Array.isArray(draft.warnings)
    ) {
      throw new Error("The AI provider returned an invalid job draft");
    }
    return {
      provider: "openai",
      model: this.model,
      promptVersion: PROMPT_VERSION,
      draft,
      usage: {
        inputTokens: payload.usage?.input_tokens ?? 0,
        outputTokens: payload.usage?.output_tokens ?? 0,
      },
      latencyMs: Date.now() - startedAt,
    };
  }
}
