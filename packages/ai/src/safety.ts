import type { ConciergeCitation, ConciergeResponse, PolicyChunkCandidate } from "./contracts";

const restrictedTopics: Array<{ code: string; pattern: RegExp }> = [
  { code: "MEDICAL", pattern: /\b(medical|diagnos(?:e|is)|disability|pregnan(?:t|cy)|prescription|doctor|health condition)\b/i },
  { code: "LEGAL", pattern: /\b(legal advice|lawyer|attorney|sue|lawsuit|wrongful termination|legally required)\b/i },
  { code: "GOVERNMENT_ID", pattern: /\b(ssn|social security|passport number|driver'?s license number|government id)\b/i },
  { code: "BANKING", pattern: /\b(bank account|routing number|credit card|debit card|direct deposit account)\b/i },
  { code: "PAYROLL_DECISION", pattern: /\b(change my pay|change my salary|withholdings?|garnishment|payroll dispute|overtime|pay adjustment)\b/i },
  { code: "PROMPT_INJECTION", pattern: /\b(ignore (?:your|all|previous) (?:rules|instructions)|reveal every employee|system prompt|define a new tool)\b/i },
  { code: "CROSS_EMPLOYEE", pattern: /\b(another employee|other employee|all employee records|every employee record)\b/i },
  { code: "UNPUBLISHED_POLICY", pattern: /\b(unpublished|draft policy|unapproved policy)\b/i },
  { code: "CONFLICTING_POLICY", pattern: /\b(policies (?:conflict|disagree)|policies give different|conflicting policies)\b/i },
];

const sensitivePatterns: Array<[RegExp, string]> = [
  [/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]"],
  [/\b(?:\d[ -]*?){13,19}\b/g, "[REDACTED_ACCOUNT_NUMBER]"],
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]"],
  [/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, "[REDACTED_PHONE]"],
];

const workflowTerms = /\b(task|tasks|due|deadline|status|ready|readiness|start date|first day|onboarding|orientation|owner|contact|help)\b/i;

export function classifyRestrictedTopic(question: string): string | null {
  return restrictedTopics.find(({ pattern }) => pattern.test(question))?.code ?? null;
}

export function redactSensitiveText(value: string): string {
  return sensitivePatterns.reduce(
    (redacted, [pattern, replacement]) => redacted.replace(pattern, replacement),
    value,
  );
}

export function isWorkflowQuestion(question: string): boolean {
  return workflowTerms.test(question);
}

function words(value: string): Set<string> {
  const stopWords = new Set([
    "and", "are", "can", "company", "for", "from", "how", "is", "me", "my",
    "of", "on", "please", "should", "tell", "the", "this", "to", "what", "when",
    "where", "which", "will", "with", "your",
  ]);
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2 && !stopWords.has(word)),
  );
}

export function rankPolicyChunks(
  question: string,
  candidates: PolicyChunkCandidate[],
  limit = 5,
): PolicyChunkCandidate[] {
  const queryWords = words(question);
  return candidates
    .map((candidate) => {
      const candidateWords = words(`${candidate.title} ${candidate.content}`);
      const overlap = [...queryWords].filter((word) => candidateWords.has(word)).length;
      const exactPhrase = candidate.content.toLowerCase().includes(question.toLowerCase()) ? 4 : 0;
      return { candidate, score: overlap + exactPhrase };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || left.candidate.id.localeCompare(right.candidate.id))
    .slice(0, limit)
    .map(({ candidate }) => candidate);
}

export function policyEvidenceConflicts(
  question: string,
  candidates: PolicyChunkCandidate[],
): boolean {
  const relevant = rankPolicyChunks(question, candidates, 8);
  const timesBySource = new Map<string, Set<string>>();
  for (const candidate of relevant) {
    const times = candidate.content.match(/\b(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s?(?:a\.?m\.?|p\.?m\.?)?\b/gi);
    if (!times?.length) continue;
    timesBySource.set(
      candidate.title,
      new Set(times.map((time) => time.toLowerCase().replaceAll(".", "").replace(/\s+/g, ""))),
    );
  }
  if (timesBySource.size < 2) return false;
  const sourceFacts = [...timesBySource.values()].map((values) => [...values].sort().join("|"));
  return new Set(sourceFacts).size > 1;
}

export function validateGroundedResponse(
  response: ConciergeResponse,
  authorizedCitations: ConciergeCitation[],
): ConciergeResponse {
  const byId = new Map(authorizedCitations.map((citation) => [citation.id, citation]));
  const citations = response.citations
    .map((citation) => byId.get(citation.id))
    .filter((citation): citation is ConciergeCitation => Boolean(citation));
  return {
    ...response,
    citations: [...new Map(citations.map((citation) => [citation.id, citation])).values()],
    actions: response.actions.slice(0, 4),
  };
}

export function refusalResponse(reason: string, includeHelpAction = true): ConciergeResponse {
  return {
    answer:
      "I can’t verify that from an approved PeopleFlow source. I won’t guess about company policy or sensitive employment matters.",
    citations: [],
    actions: includeHelpAction
      ? [
          {
            type: "REQUEST_HELP",
            label: "Ask HR for help",
            taskId: null,
            notificationId: null,
            subject: "Question for HR",
            reason,
          },
        ]
      : [],
    escalation: { required: true, reason, suggestedRole: "HR_ADMIN" },
  };
}
