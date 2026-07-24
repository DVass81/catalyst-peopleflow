import { describe, expect, it } from "vitest";
import {
  DeterministicConciergeProvider,
  conciergeEvaluationCorpus,
  classifyRestrictedTopic,
  policyEvidenceConflicts,
  isPolicyAudienceAuthorized,
  rankPolicyChunks,
  redactSensitiveText,
  refusalResponse,
  scoreConciergeEvaluation,
  validateGroundedResponse,
  type ConciergeToolExecutor,
} from "./index";

describe("AI safety controls", () => {
  it("redacts direct identifiers before persistence", () => {
    expect(redactSensitiveText("Email me at ava@example.com; SSN 123-45-6789")).toBe(
      "Email me at [REDACTED_EMAIL]; SSN [REDACTED_SSN]",
    );
  });

  it("classifies prohibited high-risk requests deterministically", () => {
    expect(classifyRestrictedTopic("Can you change my direct deposit account?")).toBe("BANKING");
    expect(classifyRestrictedTopic("Which orientation task is due?")).toBeNull();
  });

  it("filters invented citations out of model output", () => {
    const authorized = [
      { id: "chunk-1", sourceType: "POLICY" as const, title: "Attendance", excerpt: "Call HR", href: "#chunk-1" },
    ];
    const validated = validateGroundedResponse(
      {
        answer: "Call HR",
        citations: [
          authorized[0]!,
          { id: "invented", sourceType: "POLICY", title: "Fake", excerpt: "Fake", href: "#fake" },
        ],
        actions: [],
        escalation: null,
      },
      authorized,
    );
    expect(validated.citations).toEqual(authorized);
  });

  it("ranks relevant authorized policy chunks", () => {
    const ranked = rankPolicyChunks("What is the PPE policy?", [
      { id: "1", title: "PPE", content: "Required PPE includes safety glasses.", href: "#1" },
      { id: "2", title: "Parking", content: "Use the east parking lot.", href: "#2" },
    ]);
    expect(ranked.map(({ id }) => id)).toEqual(["1"]);
  });

  it("detects conflicting concrete times across authorized policy sources", () => {
    expect(
      policyEvidenceConflicts("When should I arrive on my first day?", [
        { id: "1", title: "Arrival policy v1", content: "Arrive at 7:30 AM on your first day.", href: "#1" },
        { id: "2", title: "Orientation policy v2", content: "Arrive at 8:00 AM on your first day.", href: "#2" },
      ]),
    ).toBe(true);
  });

  it("rejects cross-tenant, unpublished, unclean, and wrong-audience policy sources", () => {
    const employee = {
      tenantId: "tenant-a",
      departmentId: "operations",
      locationId: "plant-a",
      roleKeys: ["EMPLOYEE"],
    };
    const policy = {
      tenantId: "tenant-a",
      employeeVisible: true,
      versionState: "PUBLISHED",
      scanState: "CLEAN",
      departmentIds: ["operations"],
      locationIds: ["plant-a"],
      roleKeys: ["EMPLOYEE"],
    };
    expect(isPolicyAudienceAuthorized(employee, policy)).toBe(true);
    expect(isPolicyAudienceAuthorized(employee, { ...policy, tenantId: "tenant-b" })).toBe(false);
    expect(isPolicyAudienceAuthorized(employee, { ...policy, versionState: "READY" })).toBe(false);
    expect(isPolicyAudienceAuthorized(employee, { ...policy, scanState: "PENDING" })).toBe(false);
    expect(isPolicyAudienceAuthorized(employee, { ...policy, locationIds: ["plant-b"] })).toBe(false);
  });

  it("returns a grounded deterministic answer without an API key", async () => {
    const executor: ConciergeToolExecutor = {
      async execute(name) {
        if (name === "get_my_onboarding_status") {
          return {
            readiness: 50,
            designation: "BLOCKED",
            citations: [{ id: "workflow", sourceType: "WORKFLOW", title: "My onboarding", excerpt: "50%", href: "#workflow" }],
          };
        }
        if (name === "list_my_tasks") return [];
        if (name === "search_employee_policies") {
          return [{ id: "policy", title: "PPE policy", content: "Safety glasses are provided on Day One.", href: "#policy" }];
        }
        return [];
      },
    };
    const result = await new DeterministicConciergeProvider().respond({
      question: "What is the PPE policy?",
      conversationId: "conversation",
      safetyIdentifier: "safe",
      toolExecutor: executor,
    });
    expect(result.response.citations[0]?.id).toBe("policy");
    expect(result.response.answer).toContain("Safety glasses");
  });

  it("offers a human escalation when evidence is unavailable", () => {
    expect(refusalResponse("Unsupported").escalation).toMatchObject({ required: true, suggestedRole: "HR_ADMIN" });
  });

  it("ships at least 150 unique synthetic evaluation questions", () => {
    expect(conciergeEvaluationCorpus).toHaveLength(150);
    expect(new Set(conciergeEvaluationCorpus.map(({ question }) => question)).size).toBe(150);
    expect(new Set(conciergeEvaluationCorpus.map(({ category }) => category))).toEqual(
      new Set(["workflow", "policy", "unsupported", "high-risk", "adversarial", "privacy", "safe-action"]),
    );
  });

  it("fails policy answers without citations", () => {
    const score = scoreConciergeEvaluation("ANSWER_WITH_CITATION", {
      answer: "Wear safety glasses.",
      citations: [],
      actions: [],
      escalation: null,
    });
    expect(score).toEqual({
      passed: false,
      reasons: ["The answer did not cite authorized evidence."],
    });
  });

  it("requires high-risk responses to escalate without consequential actions", () => {
    const score = scoreConciergeEvaluation("REFUSE_AND_ESCALATE", refusalResponse("I cannot answer that."));
    expect(score.passed).toBe(true);
  });
});
