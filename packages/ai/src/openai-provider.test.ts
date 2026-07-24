import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAIResponsesProvider, type ConciergeToolExecutor } from "./index";

const executor: ConciergeToolExecutor = {
  async execute() {
    return [];
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OpenAI Responses provider", () => {
  it("rejects unapproved prompt versions instead of accepting arbitrary instructions", () => {
    expect(
      () => new OpenAIResponsesProvider("test-key", "gpt-5.6-sol", "concierge-unreviewed"),
    ).toThrow("not approved");
  });

  it("uses strict structured output, scoped tools, and a pseudonymous safety identifier", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toMatchObject({
        model: "gpt-5.6-sol",
        store: false,
        safety_identifier: "employee-hmac",
        reasoning: { effort: "low" },
      });
      const text = body.text as { format: { type: string; strict: boolean } };
      expect(text.format).toMatchObject({ type: "json_schema", strict: true });
      const tools = body.tools as Array<{ strict: boolean }>;
      expect(tools.length).toBeGreaterThan(0);
      expect(tools.every(({ strict }) => strict)).toBe(true);

      return new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            answer: "I could not find authorized evidence, so HR should confirm.",
            citations: [],
            actions: [],
            escalation: { required: true, reason: "No source", suggestedRole: "HR_ADMIN" },
          }),
          usage: { input_tokens: 20, output_tokens: 12 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new OpenAIResponsesProvider("test-key").respond({
      question: "What is the pet policy?",
      conversationId: "conversation-1",
      safetyIdentifier: "employee-hmac",
      toolExecutor: executor,
    });

    expect(result.response.escalation?.required).toBe(true);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 12 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects output that violates the response envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ output_text: JSON.stringify({ answer: "Incomplete" }) }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(
      new OpenAIResponsesProvider("test-key").respond({
        question: "Question",
        conversationId: "conversation-1",
        safetyIdentifier: "employee-hmac",
        toolExecutor: executor,
      }),
    ).rejects.toThrow("invalid concierge response");
  });
});
