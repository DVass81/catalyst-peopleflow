import { describe, expect, it, vi } from "vitest";
import { OpenAIRecruitingEvidenceProvider } from "./recruiting-provider";

const criterion = {
  id: "criterion-1",
  key: "welding-certification",
  label: "Welding certification",
  description: "Current AWS welding certification",
  importance: "REQUIRED" as const,
  sortOrder: 1,
};

describe("OpenAI recruiting evidence provider", () => {
  it("requires an authorized tool call and validates verbatim citations", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output: [{
          type: "function_call",
          name: "get_candidate_evidence_context",
          call_id: "call-1",
          arguments: JSON.stringify({ applicationId: "application-1" }),
        }],
        usage: { input_tokens: 10, output_tokens: 2 },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        output_text: JSON.stringify({
          findings: [{
            criterionId: "criterion-1",
            decision: "MEETS",
            rationale: "The résumé explicitly lists the certification.",
            confidence: 0.93,
            citations: [{ segmentId: "segment-1", excerpt: "AWS Certified Welding Inspector" }],
          }],
          summary: "Evidence extracted for recruiter review.",
          warnings: [],
        }),
        usage: { input_tokens: 20, output_tokens: 10 },
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenAIRecruitingEvidenceProvider("test-key", "test-model");
    const result = await provider.analyze({
      applicationId: "application-1",
      requisitionTitle: "Production Welder",
      criteria: [criterion],
      safetyIdentifier: "tenant-user",
      toolExecutor: {
        execute: vi.fn().mockResolvedValue({
          segments: [{
            id: "segment-1",
            ordinal: 0,
            heading: "Certifications",
            content: "AWS Certified Welding Inspector",
          }],
          warnings: [],
        }),
      },
    });
    expect(result.matrix.findings[0]?.decision).toBe("MEETS");
    expect(result.usage).toEqual({ inputTokens: 30, outputTokens: 12 });
  });
});
