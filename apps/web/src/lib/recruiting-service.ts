import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  OpenAIRecruitingEvidenceProvider,
  OpenAIJobArchitectProvider,
  type RecruitingEvidenceProvider,
} from "@catalyst/ai";
import {
  Prisma,
  type TenantTransaction,
  withTenant,
} from "@catalyst/database";
import {
  buildConservativeEvidenceMatrix,
  buildSafeRequisitionDraft,
  normalizeCandidateText,
  parseRecruitingCsv,
  reviewJobLanguage,
  segmentCandidateText,
  type CandidateEvidenceSegment,
  type EvidenceMatrix,
  type NormalizedApplication,
  type QualificationCriterion,
} from "@catalyst/recruiting";
import { z } from "zod";
import { launchEmployeeWorkflow } from "./workspace-service";
import { AppError } from "./errors";
import type { Principal } from "./principal";

const providerSchema = z.enum([
  "GENERIC_WEBHOOK",
  "GREENHOUSE",
  "LEVER",
  "CSV",
  "INDEED",
  "LINKEDIN",
]);

const criterionInput = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9-]{2,79}$/),
  label: z.string().trim().min(2).max(140),
  description: z.string().trim().min(5).max(1_000),
  importance: z.enum(["REQUIRED", "PREFERRED"]),
});

const jobArchitectInput = z.object({
  title: z.string().trim().min(2).max(160),
  departmentName: z.string().trim().min(2).max(120),
  locationName: z.string().trim().min(2).max(160),
  employmentType: z.string().trim().min(2).max(80),
  context: z.string().trim().min(20).max(5_000),
});

const requisitionInput = z.object({
  externalId: z.string().trim().max(200).optional().or(z.literal("")),
  sourceProvider: providerSchema.default("CSV"),
  title: z.string().trim().min(2).max(160),
  departmentName: z.string().trim().min(2).max(120),
  locationName: z.string().trim().min(2).max(160),
  employmentType: z.string().trim().min(2).max(80),
  description: z.string().trim().min(20).max(20_000),
  criteria: z.array(criterionInput).min(1).max(30),
});

const importApplicationInput = z.object({
  requisitionId: z.uuid(),
  connectionId: z.uuid().optional().nullable(),
  sourceProvider: providerSchema,
  externalCandidateId: z.string().trim().min(1).max(240),
  externalApplicationId: z.string().trim().min(1).max(240),
  sourceLabel: z.string().trim().min(1).max(120),
  displayName: z.string().trim().min(2).max(160),
  email: z.email().max(320).optional().nullable(),
  stage: z.enum(["NEW", "REVIEW", "INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"]),
  appliedAt: z.iso.datetime(),
  resumeText: z.string().max(120_000).optional().nullable(),
  resumeFileName: z.string().trim().min(1).max(240).default("resume.txt"),
});

const importBatchInput = z.object({
  applications: z.array(importApplicationInput).min(1).max(250),
});

const connectionInput = z.object({
  provider: providerSchema,
  name: z.string().trim().min(2).max(120),
  partnerApproved: z.boolean().default(false),
  mode: z.enum(["WEBHOOK", "CSV", "API"]).default("WEBHOOK"),
  apiKey: z.string().trim().min(8).max(2_000).optional(),
});

const reviewInput = z.object({
  decision: z.enum(["CONFIRMED", "OVERRIDDEN", "NEEDS_MORE_INFO"]),
  overrideDecision: z.enum(["MEETS", "DOES_NOT_MEET", "UNCLEAR"]).optional().nullable(),
  reason: z.string().trim().min(5).max(2_000),
}).superRefine((value, context) => {
  if (value.decision === "OVERRIDDEN" && !value.overrideDecision) {
    context.addIssue({
      code: "custom",
      message: "An override decision is required.",
      path: ["overrideDecision"],
    });
  }
});

const handoffInput = z.object({
  templateVersionId: z.uuid(),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  personalEmail: z.email().max(320).optional().or(z.literal("")),
  position: z.string().trim().min(2).max(120),
  startDate: z.iso.date(),
  departmentId: z.uuid(),
  locationId: z.uuid(),
  employmentType: z.enum(["Full-time", "Part-time", "Contractor"]),
  workArrangement: z.enum(["On-site", "Hybrid", "Remote"]),
});

const approvalDecisionInput = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().min(5).max(2_000),
  expectedVersion: z.number().int().positive(),
});

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function emailHash(value: string | null | undefined): string | null {
  if (!value) return null;
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

function requestHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function credentialKey(): Buffer | null {
  const encoded = process.env.RECRUITING_CREDENTIALS_ENCRYPTION_KEY;
  if (!encoded) return null;
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new AppError(
      "CREDENTIAL_KEY_INVALID",
      "RECRUITING_CREDENTIALS_ENCRYPTION_KEY must be a base64-encoded 32-byte key.",
      503,
    );
  }
  return key;
}

function encryptCredential(value: string): string {
  const key = credentialKey();
  if (!key) {
    throw new AppError(
      "CREDENTIAL_VAULT_UNAVAILABLE",
      "Configure the recruiting credential-encryption key before storing ATS credentials.",
      503,
    );
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${ciphertext.toString("base64")}`;
}

function decryptCredential(value: string): string {
  const key = credentialKey();
  if (!key) {
    throw new AppError(
      "CREDENTIAL_VAULT_UNAVAILABLE",
      "The recruiting credential-encryption key is unavailable.",
      503,
    );
  }
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  if (!ivValue || !tagValue || !ciphertextValue) {
    throw new AppError("CREDENTIAL_INVALID", "The stored recruiting credential is invalid.", 503);
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivValue, "base64"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function costMicros(usage: { inputTokens: number; outputTokens: number }): number {
  return Math.ceil(usage.inputTokens * 0.25 + usage.outputTokens * 2);
}

function safetyIdentifier(principal: Principal): string {
  return createHash("sha256")
    .update(`${principal.tenantId}:${principal.actorUserId}:recruiting`)
    .digest("hex");
}

async function requireRecruitingEnabled(
  transaction: TenantTransaction,
  tenantId: string,
) {
  const tenant = await transaction.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: {
      recruitingIntelligenceEnabled: true,
      recruitingSafeActionsEnabled: true,
      aiMonthlyTokenBudget: true,
    },
  });
  if (!tenant.recruitingIntelligenceEnabled) {
    throw new AppError(
      "RECRUITING_DISABLED",
      "Recruiting intelligence is not enabled for this organization.",
      403,
    );
  }
  return tenant;
}

export async function getRecruitingWorkspace(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const tenant = await requireRecruitingEnabled(transaction, principal.tenantId);
    const [requisitions, applications, approvals, connections] = await Promise.all([
      transaction.jobRequisition.findMany({
        where: { tenantId: principal.tenantId },
        include: {
          criteria: { where: { active: true }, orderBy: { sortOrder: "asc" } },
          _count: { select: { applications: true } },
        },
        orderBy: { openedAt: "desc" },
      }),
      transaction.application.findMany({
        where: { tenantId: principal.tenantId },
        include: {
          candidate: true,
          requisition: { select: { title: true } },
          documents: { select: { id: true, state: true, warnings: true } },
          interviewPlans: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          evidenceRuns: {
            where: { status: "SUCCEEDED" },
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              findings: {
                include: {
                  criterion: { select: { label: true, importance: true, sortOrder: true } },
                  citations: { orderBy: { rank: "asc" } },
                  review: true,
                },
                orderBy: { criterion: { sortOrder: "asc" } },
              },
            },
          },
        },
        orderBy: { appliedAt: "desc" },
        take: 250,
      }),
      transaction.recruitingApproval.findMany({
        where: { tenantId: principal.tenantId, status: "PROPOSED" },
        include: { application: { include: { candidate: true, requisition: true } } },
        orderBy: { createdAt: "asc" },
      }),
      transaction.recruitingConnection.findMany({
        where: { tenantId: principal.tenantId },
        select: {
          id: true,
          provider: true,
          name: true,
          state: true,
          lastHealthyAt: true,
          lastErrorCode: true,
          updatedAt: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);
    const stageCounts = applications.reduce<Record<string, number>>((counts, application) => {
      counts[application.stage] = (counts[application.stage] ?? 0) + 1;
      return counts;
    }, {});
    const findings = applications.flatMap((application) =>
      application.evidenceRuns[0]?.findings ?? [],
    );
    const reviewedFindings = findings.filter((finding) => finding.review);
    const overriddenFindings = reviewedFindings.filter(
      (finding) => finding.review?.decision === "OVERRIDDEN",
    );
    return {
      features: {
        recruitingIntelligenceEnabled: tenant.recruitingIntelligenceEnabled,
        recruitingSafeActionsEnabled: tenant.recruitingSafeActionsEnabled,
      },
      metrics: {
        activeRequisitions: requisitions.filter((item) => item.state === "OPEN").length,
        applications: applications.length,
        awaitingEvidence: applications.filter((item) => !item.evidenceRuns.length).length,
        approvals: approvals.length,
      },
      stageCounts,
      governance: {
        reviewCoverage: findings.length
          ? Math.round((reviewedFindings.length / findings.length) * 100)
          : 0,
        overrideRate: reviewedFindings.length
          ? Math.round((overriddenFindings.length / reviewedFindings.length) * 100)
          : 0,
        unclearRequired: findings.filter(
          (finding) =>
            finding.criterion.importance === "REQUIRED" &&
            (finding.review?.overrideDecision ?? finding.decision) === "UNCLEAR",
        ).length,
        automatedDispositions: 0,
      },
      requisitions: requisitions.map((item) => ({
        id: item.id,
        title: item.title,
        departmentName: item.departmentName,
        locationName: item.locationName,
        state: item.state,
        applicationCount: item._count.applications,
        criteria: item.criteria,
      })),
      applications: applications.map((item) => {
        const run = item.evidenceRuns[0];
        return {
          id: item.id,
          candidateName: item.candidate.displayName,
          requisitionTitle: item.requisition.title,
          source: item.sourceLabel,
          stage: item.stage,
          appliedAt: item.appliedAt.toISOString(),
          version: item.version,
          documentState: item.documents[0]?.state ?? null,
          warnings: item.documents.flatMap((document) => document.warnings),
          evidenceRunId: run?.id ?? null,
          findings: run?.findings.map((finding) => ({
            id: finding.id,
            criterionId: finding.criterionId,
            criterionLabel: finding.criterion.label,
            importance: finding.criterion.importance,
            decision: finding.decision,
            rationale: finding.rationale,
            confidence: finding.confidence,
            citations: finding.citations.map((citation) => ({
              segmentId: citation.segmentId,
              excerpt: citation.excerpt,
            })),
            review: finding.review
              ? {
                  decision: finding.review.decision,
                  overrideDecision: finding.review.overrideDecision,
                  reason: finding.review.reason,
                }
              : null,
          })) ?? [],
          interviewPlan: item.interviewPlans[0]
            ? {
                id: item.interviewPlans[0].id,
                state: item.interviewPlans[0].state,
                version: item.interviewPlans[0].version,
                kit: item.interviewPlans[0].kit,
              }
            : null,
        };
      }),
      approvals: approvals.map((approval) => ({
        id: approval.id,
        type: approval.type,
        status: approval.status,
        version: approval.version,
        candidateName: approval.application.candidate.displayName,
        requisitionTitle: approval.application.requisition.title,
        expiresAt: approval.expiresAt.toISOString(),
      })),
      connections,
    };
  });
}

export async function createInterviewPlan(
  principal: Principal,
  applicationId: string,
) {
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const application = await transaction.application.findFirst({
      where: {
        id: applicationId,
        tenantId: principal.tenantId,
        stage: { in: ["REVIEW", "INTERVIEW", "OFFER"] },
      },
      include: {
        requisition: {
          include: {
            criteria: { where: { active: true }, orderBy: { sortOrder: "asc" } },
          },
        },
        evidenceRuns: {
          where: { status: "SUCCEEDED" },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            findings: { include: { review: true } },
          },
        },
        interviewPlans: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
    if (!application) {
      throw new AppError(
        "APPLICATION_NOT_INTERVIEW_ELIGIBLE",
        "The application is not available for an interview-plan proposal.",
        422,
      );
    }
    const existingPlan = application.interviewPlans[0];
    if (existingPlan) {
      return {
        id: existingPlan.id,
        state: existingPlan.state,
        version: existingPlan.version,
        kit: existingPlan.kit,
      };
    }
    const findingByCriterion = new Map(
      (application.evidenceRuns[0]?.findings ?? []).map((finding) => [
        finding.criterionId,
        finding,
      ]),
    );
    const questions = application.requisition.criteria.map((criterion, index) => {
      const finding = findingByCriterion.get(criterion.id);
      return {
        id: `question-${index + 1}`,
        criterionId: criterion.id,
        criterionLabel: criterion.label,
        importance: criterion.importance,
        question: `Describe a specific example that demonstrates ${criterion.description.toLowerCase()}`,
        evidenceAnchor:
          finding?.review?.overrideDecision ??
          finding?.decision ??
          "UNCLEAR",
        scorecard: [
          "1 — no job-related example",
          "2 — partial example with unclear individual contribution",
          "3 — specific action and observable result",
          "4 — specific action, result, and relevant risk or tradeoff",
        ],
      };
    });
    const kit = {
      title: `${application.requisition.title} structured interview`,
      instructions: [
        "Ask every candidate the same core questions.",
        "Record job-related evidence, not personality or culture fit.",
        "Do not ask about protected or medical information.",
        "The interviewer makes no automated disposition in this workspace.",
      ],
      questions,
    };
    const plan = await transaction.interviewPlan.create({
      data: {
        tenantId: principal.tenantId,
        requisitionId: application.requisitionId,
        applicationId: application.id,
        state: "DRAFT",
        kit: json(kit),
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.interview_plan.proposed",
        entityType: "InterviewPlan",
        entityId: plan.id,
        source: "SYSTEM",
        metadata: { applicationId, questionCount: questions.length },
      },
    });
    return { id: plan.id, state: plan.state, version: plan.version, kit };
  });
}

export async function approveInterviewPlan(
  principal: Principal,
  planId: string,
  rawInput: unknown,
) {
  const input = z.object({ expectedVersion: z.number().int().positive() }).parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const updated = await transaction.interviewPlan.updateMany({
      where: {
        id: planId,
        tenantId: principal.tenantId,
        state: "DRAFT",
        version: input.expectedVersion,
      },
      data: {
        state: "APPROVED",
        approvedByUserId: principal.actorUserId,
        approvedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new AppError(
        "INTERVIEW_PLAN_VERSION_CONFLICT",
        "The interview plan changed; refresh and try again.",
        409,
      );
    }
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.interview_plan.approved",
        entityType: "InterviewPlan",
        entityId: planId,
        source: "USER",
        previous: { state: "DRAFT", version: input.expectedVersion },
        next: { state: "APPROVED", version: input.expectedVersion + 1 },
      },
    });
    return { id: planId, state: "APPROVED", version: input.expectedVersion + 1 };
  });
}

export async function getRecruitingGovernanceReport(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const [tenant, requisitions, applications, recentEvents] = await Promise.all([
      transaction.tenant.findUniqueOrThrow({
        where: { id: principal.tenantId },
        select: { name: true },
      }),
      transaction.jobRequisition.findMany({
        where: { tenantId: principal.tenantId },
        select: { id: true, title: true, state: true },
        orderBy: { title: "asc" },
      }),
      transaction.application.findMany({
        where: { tenantId: principal.tenantId },
        include: {
          evidenceRuns: {
            where: { status: "SUCCEEDED" },
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              findings: {
                include: {
                  criterion: { select: { importance: true } },
                  review: true,
                },
              },
            },
          },
        },
      }),
      transaction.auditEvent.findMany({
        where: {
          tenantId: principal.tenantId,
          eventType: { startsWith: "recruiting." },
        },
        select: {
          eventType: true,
          entityType: true,
          entityId: true,
          source: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: "desc" },
        take: 500,
      }),
    ]);
    const byStage = applications.reduce<Record<string, number>>((counts, application) => {
      counts[application.stage] = (counts[application.stage] ?? 0) + 1;
      return counts;
    }, {});
    const bySource = applications.reduce<Record<string, number>>((counts, application) => {
      counts[application.sourceProvider] = (counts[application.sourceProvider] ?? 0) + 1;
      return counts;
    }, {});
    const findings = applications.flatMap((application) =>
      application.evidenceRuns[0]?.findings ?? [],
    );
    const reviewed = findings.filter((finding) => finding.review);
    const overrides = reviewed.filter((finding) => finding.review?.decision === "OVERRIDDEN");
    const unclearRequired = findings.filter(
      (finding) =>
        finding.criterion.importance === "REQUIRED" &&
        (finding.review?.overrideDecision ?? finding.decision) === "UNCLEAR",
    ).length;
    return {
      title: `${tenant.name} recruiting governance report`,
      generatedAt: new Date().toISOString(),
      methodologyVersion: "recruiting-governance-v1",
      scope: {
        requisitions: requisitions.length,
        applications: applications.length,
        evidenceFindings: findings.length,
      },
      processMetrics: {
        applicationsByStage: byStage,
        applicationsBySource: bySource,
        humanReviewCoveragePercentage: findings.length
          ? Math.round((reviewed.length / findings.length) * 100)
          : 0,
        reviewerOverridePercentage: reviewed.length
          ? Math.round((overrides.length / reviewed.length) * 100)
          : 0,
        unclearRequiredCriteria: unclearRequired,
        automatedDispositionCount: 0,
      },
      requisitions,
      controls: [
        "AI output cannot change application stage.",
        "Every MEETS finding requires a verbatim authorized citation.",
        "Human review is stored separately from AI evidence.",
        "Only an ATS HIRED stage can enter an approval-gated onboarding handoff.",
      ],
      candidateNoticeTemplate: {
        heading: "How assisted review is used",
        body: "The organization may use software to extract job-related evidence from submitted application materials. The software does not make the hiring decision. An authorized person reviews the evidence and makes any employment decision. Contact the organization to request an accommodation or information about the review process.",
      },
      limitations: [
        "This process report is not a jurisdiction-specific bias audit.",
        "Protected-class selection-rate analysis is disabled until collection, consent, methodology, minimum sample sizes, and legal approval are configured.",
        "No fairness conclusion should be drawn from small or synthetic samples.",
      ],
      recentAuditEvents: recentEvents.map((event) => ({
        ...event,
        occurredAt: event.occurredAt.toISOString(),
      })),
    };
  });
}

export async function createJobRequisition(
  principal: Principal,
  rawInput: unknown,
) {
  const input = requisitionInput.parse(rawInput);
  const uniqueKeys = new Set(input.criteria.map((criterion) => criterion.key));
  if (uniqueKeys.size !== input.criteria.length) {
    throw new AppError("DUPLICATE_CRITERION", "Criterion keys must be unique.", 422);
  }
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const requisition = await transaction.jobRequisition.create({
      data: {
        tenantId: principal.tenantId,
        externalId: input.externalId || null,
        sourceProvider: input.sourceProvider,
        title: input.title,
        departmentName: input.departmentName,
        locationName: input.locationName,
        employmentType: input.employmentType,
        description: input.description,
        criteria: {
          create: input.criteria.map((criterion, index) => ({
            tenantId: principal.tenantId,
            ...criterion,
            sortOrder: index + 1,
          })),
        },
      },
      include: { criteria: { orderBy: { sortOrder: "asc" } } },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.requisition.created",
        entityType: "JobRequisition",
        entityId: requisition.id,
        source: "USER",
        next: {
          title: requisition.title,
          sourceProvider: requisition.sourceProvider,
          criteriaCount: requisition.criteria.length,
        },
      },
    });
    return requisition;
  });
}

export async function draftJobRequisition(
  principal: Principal,
  rawInput: unknown,
) {
  const input = jobArchitectInput.parse(rawInput);
  await withTenant(principal.tenantId, (transaction) =>
    requireRecruitingEnabled(transaction, principal.tenantId),
  );
  let result: {
    provider: string;
    model: string;
    promptVersion: string;
    draft: ReturnType<typeof buildSafeRequisitionDraft>;
    usage: { inputTokens: number; outputTokens: number };
  };
  if (process.env.OPENAI_API_KEY) {
    try {
      const generated = await new OpenAIJobArchitectProvider(
        process.env.OPENAI_API_KEY,
        process.env.OPENAI_RECRUITING_MODEL || "gpt-5.6-sol",
      ).draft({
        ...input,
        safetyIdentifier: safetyIdentifier(principal),
      });
      result = generated;
    } catch {
      result = {
        provider: "deterministic",
        model: "safe-job-draft-v1",
        promptVersion: "fallback-v1",
        draft: {
          ...buildSafeRequisitionDraft(input),
          warnings: [
            "AI drafting was unavailable; a conservative editable draft was generated.",
          ],
        },
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    }
  } else {
    result = {
      provider: "deterministic",
      model: "safe-job-draft-v1",
      promptVersion: "fallback-v1",
      draft: buildSafeRequisitionDraft(input),
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }

  const validated = requisitionInput.parse({
    ...result.draft,
    sourceProvider: "CSV",
  });
  const keys = new Set(validated.criteria.map((criterion) => criterion.key));
  if (keys.size !== validated.criteria.length) {
    throw new AppError(
      "INVALID_JOB_DRAFT",
      "The draft contains duplicate criterion keys.",
      422,
    );
  }
  const warnings = [
    ...new Set([
      ...result.draft.warnings,
      ...reviewJobLanguage(validated.description),
    ]),
  ];
  await withTenant(principal.tenantId, async (transaction) => {
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.requisition.drafted",
        entityType: "JobRequisitionDraft",
        entityId: createHash("sha256").update(`${validated.title}:${Date.now()}`).digest("hex"),
        source: result.provider === "openai" ? "AI" : "SYSTEM",
        metadata: {
          provider: result.provider,
          model: result.model,
          promptVersion: result.promptVersion,
          criteriaCount: validated.criteria.length,
          warningCount: warnings.length,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
        },
      },
    });
  });
  return {
    draft: {
      ...result.draft,
      ...validated,
      warnings,
    },
    provider: result.provider,
    model: result.model,
    promptVersion: result.promptVersion,
  };
}

async function upsertApplication(
  transaction: TenantTransaction,
  tenantId: string,
  input: z.infer<typeof importApplicationInput>,
) {
  const requisition = await transaction.jobRequisition.findFirst({
    where: { id: input.requisitionId, tenantId, state: "OPEN" },
    select: { id: true },
  });
  if (!requisition) {
    throw new AppError("REQUISITION_NOT_FOUND", "The open requisition was not found.", 404);
  }
  if (input.connectionId) {
    const connection = await transaction.recruitingConnection.findFirst({
      where: { id: input.connectionId, tenantId, provider: input.sourceProvider },
      select: { id: true, state: true, config: true },
    });
    if (!connection) {
      throw new AppError("CONNECTION_NOT_FOUND", "The recruiting connection was not found.", 404);
    }
    const config = connection.config as Record<string, unknown>;
    if (
      ["INDEED", "LINKEDIN"].includes(input.sourceProvider) &&
      config.partnerApproved !== true
    ) {
      throw new AppError(
        "PARTNER_APPROVAL_REQUIRED",
        `${input.sourceProvider} ingestion requires an approved partner integration.`,
        422,
      );
    }
  } else if (!["CSV", "GENERIC_WEBHOOK"].includes(input.sourceProvider)) {
    throw new AppError(
      "CONNECTION_REQUIRED",
      "This recruiting source requires a configured connection.",
      422,
    );
  }

  const candidate = await transaction.candidate.upsert({
    where: {
      tenantId_sourceProvider_externalCandidateId: {
        tenantId,
        sourceProvider: input.sourceProvider,
        externalCandidateId: input.externalCandidateId,
      },
    },
    update: {
      displayName: input.displayName,
      emailHash: emailHash(input.email),
      retentionExpiresAt: new Date(Date.now() + 365 * 86_400_000),
    },
    create: {
      tenantId,
      sourceProvider: input.sourceProvider,
      externalCandidateId: input.externalCandidateId,
      displayName: input.displayName,
      emailHash: emailHash(input.email),
      retentionExpiresAt: new Date(Date.now() + 365 * 86_400_000),
    },
  });

  const application = await transaction.application.upsert({
    where: {
      tenantId_sourceProvider_externalApplicationId: {
        tenantId,
        sourceProvider: input.sourceProvider,
        externalApplicationId: input.externalApplicationId,
      },
    },
    update: {
      candidateId: candidate.id,
      requisitionId: input.requisitionId,
      connectionId: input.connectionId ?? null,
      sourceLabel: input.sourceLabel,
      stage: input.stage,
      appliedAt: new Date(input.appliedAt),
      lastSyncedAt: new Date(),
      version: { increment: 1 },
    },
    create: {
      tenantId,
      candidateId: candidate.id,
      requisitionId: input.requisitionId,
      connectionId: input.connectionId ?? null,
      sourceProvider: input.sourceProvider,
      externalApplicationId: input.externalApplicationId,
      sourceLabel: input.sourceLabel,
      stage: input.stage,
      appliedAt: new Date(input.appliedAt),
    },
  });

  if (input.resumeText?.trim()) {
    const normalized = normalizeCandidateText(input.resumeText);
    const checksum = createHash("sha256").update(normalized.text).digest("hex");
    const segments = segmentCandidateText(normalized.text);
    const existingDocument = await transaction.candidateDocument.findUnique({
      where: { tenantId_checksumSha256: { tenantId, checksumSha256: checksum } },
      select: { id: true },
    });
    if (!existingDocument) {
      await transaction.candidateDocument.create({
        data: {
          tenantId,
          candidateId: candidate.id,
          applicationId: application.id,
          type: "RESUME",
          state: "READY",
          sourceFileName: input.resumeFileName,
          mimeType: "text/plain",
          storageKey: `candidate://${candidate.id}/${checksum}`,
          checksumSha256: checksum,
          byteSize: Buffer.byteLength(normalized.text, "utf8"),
          warnings: normalized.warnings,
          segments: {
            create: segments.map((segment) => ({
              tenantId,
              ordinal: segment.ordinal,
              heading: segment.heading,
              content: segment.content,
            })),
          },
        },
      });
    }
  }
  return application;
}

export async function importRecruitingApplications(
  principal: Principal,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = importBatchInput.parse(rawInput);
  const hash = requestHash(input);
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const existing = await transaction.idempotencyRecord.findUnique({
      where: {
        tenantId_operation_key: {
          tenantId: principal.tenantId,
          operation: "recruiting.applications.import",
          key: idempotencyKey,
        },
      },
    });
    if (existing) {
      if (existing.requestHash !== hash) {
        throw new AppError(
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was used with different input.",
          409,
        );
      }
      return {
        imported: 0,
        applicationIds: existing.resourceId ? [existing.resourceId] : [],
        replayed: true,
      };
    }
    const imported = [];
    for (const applicationInput of input.applications) {
      imported.push(await upsertApplication(transaction, principal.tenantId, applicationInput));
    }
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.applications.imported",
        entityType: "Application",
        entityId: imported[0]?.id ?? principal.tenantId,
        source: "USER",
        metadata: {
          count: imported.length,
          providers: [...new Set(input.applications.map((item) => item.sourceProvider))],
        },
      },
    });
    await transaction.idempotencyRecord.create({
      data: {
        tenantId: principal.tenantId,
        operation: "recruiting.applications.import",
        key: idempotencyKey,
        requestHash: hash,
        resourceType: "Application",
        resourceId: imported[0]?.id,
        responseCode: 201,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    return {
      imported: imported.length,
      applicationIds: imported.map((item) => item.id),
      replayed: false,
    };
  });
}

export async function importRecruitingCsv(
  principal: Principal,
  requisitionId: string,
  csv: string,
  idempotencyKey: string,
) {
  const rows = parseRecruitingCsv(csv);
  const now = new Date().toISOString();
  return importRecruitingApplications(
    principal,
    {
      applications: rows.map((row) => ({
        requisitionId,
        sourceProvider: "CSV",
        externalCandidateId: row.externalcandidateid,
        externalApplicationId: row.externalapplicationid,
        sourceLabel: row.sourcelabel || "CSV import",
        displayName: row.displayname,
        email: row.email || null,
        stage: row.stage,
        appliedAt: row.appliedat || now,
        resumeText: row.resumetext || null,
        resumeFileName: row.resumefilename || "resume.txt",
      })),
    },
    idempotencyKey,
  );
}

function providerFromEnvironment(): RecruitingEvidenceProvider | null {
  return process.env.OPENAI_API_KEY
    ? new OpenAIRecruitingEvidenceProvider(
        process.env.OPENAI_API_KEY,
        process.env.OPENAI_RECRUITING_MODEL || "gpt-5.6-sol",
        process.env.OPENAI_RECRUITING_PROMPT_VERSION || "recruiting-evidence-v1.0.0",
      )
    : null;
}

export async function analyzeCandidateEvidence(
  principal: Principal,
  applicationId: string,
  idempotencyKey: string,
) {
  const evidenceHash = requestHash({ applicationId });
  const replay = await withTenant(principal.tenantId, async (transaction) => {
    const existing = await transaction.idempotencyRecord.findUnique({
      where: {
        tenantId_operation_key: {
          tenantId: principal.tenantId,
          operation: "recruiting.evidence.generate",
          key: idempotencyKey,
        },
      },
    });
    if (!existing) return null;
    if (existing.requestHash !== evidenceHash) {
      throw new AppError(
        "IDEMPOTENCY_CONFLICT",
        "This idempotency key was used with a different application.",
        409,
      );
    }
    return { id: existing.resourceId, replayed: true as const };
  });
  if (replay) return replay;

  const loaded = await withTenant(principal.tenantId, async (transaction) => {
    const tenant = await requireRecruitingEnabled(transaction, principal.tenantId);
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);
    const [application, recruitingUsage, conciergeUsage] = await Promise.all([
      transaction.application.findFirst({
        where: { id: applicationId, tenantId: principal.tenantId },
        include: {
          requisition: {
            include: {
              criteria: {
                where: { active: true },
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          documents: {
            where: { state: "READY" },
            include: { segments: { orderBy: { ordinal: "asc" } } },
          },
        },
      }),
      transaction.candidateEvidenceRun.aggregate({
        where: { tenantId: principal.tenantId, createdAt: { gte: startOfMonth } },
        _sum: { inputTokens: true, outputTokens: true },
      }),
      transaction.aIInteraction.aggregate({
        where: { tenantId: principal.tenantId, createdAt: { gte: startOfMonth } },
        _sum: { inputTokens: true, outputTokens: true },
      }),
    ]);
    if (!application) {
      throw new AppError("APPLICATION_NOT_FOUND", "The application was not found.", 404);
    }
    const used =
      (recruitingUsage._sum.inputTokens ?? 0) +
      (recruitingUsage._sum.outputTokens ?? 0) +
      (conciergeUsage._sum.inputTokens ?? 0) +
      (conciergeUsage._sum.outputTokens ?? 0);
    if (used >= tenant.aiMonthlyTokenBudget) {
      throw new AppError("AI_BUDGET_EXCEEDED", "The organization AI budget is exhausted.", 429);
    }
    const criteria: QualificationCriterion[] = application.requisition.criteria.map((criterion) => ({
      id: criterion.id,
      key: criterion.key,
      label: criterion.label,
      description: criterion.description,
      importance: criterion.importance,
      sortOrder: criterion.sortOrder,
    }));
    const segments: CandidateEvidenceSegment[] = application.documents.flatMap((document) =>
      document.segments.map((segment) => ({
        id: segment.id,
        ordinal: segment.ordinal,
        heading: segment.heading,
        content: segment.content,
      })),
    );
    if (!segments.length) {
      throw new AppError(
        "CANDIDATE_EVIDENCE_MISSING",
        "A processed candidate document is required before analysis.",
        422,
      );
    }
    return {
      title: application.requisition.title,
      criteria,
      segments,
      warnings: application.documents.flatMap((document) => document.warnings),
    };
  });

  const provider = providerFromEnvironment();
  let matrix: EvidenceMatrix;
  let providerMetadata: {
    provider: string;
    model: string;
    promptVersion: string;
    usage: { inputTokens: number; outputTokens: number };
    latencyMs: number;
  };
  try {
    if (provider) {
      const result = await provider.analyze({
        applicationId,
        requisitionTitle: loaded.title,
        criteria: loaded.criteria,
        safetyIdentifier: safetyIdentifier(principal),
        toolExecutor: {
          execute: async (name, input) => {
            if (name !== "get_candidate_evidence_context" || input.applicationId !== applicationId) {
              throw new Error("Unsupported or unauthorized recruiting evidence request");
            }
            return { segments: loaded.segments, warnings: loaded.warnings };
          },
        },
      });
      matrix = result.matrix;
      providerMetadata = result;
    } else {
      const startedAt = Date.now();
      matrix = buildConservativeEvidenceMatrix({
        criteria: loaded.criteria,
        segments: loaded.segments,
      });
      providerMetadata = {
        provider: "deterministic",
        model: "conservative-evidence-v1",
        promptVersion: "fallback-v1",
        usage: { inputTokens: 0, outputTokens: 0 },
        latencyMs: Date.now() - startedAt,
      };
    }
  } catch (error) {
    await withTenant(principal.tenantId, async (transaction) => {
      await transaction.candidateEvidenceRun.create({
        data: {
          tenantId: principal.tenantId,
          applicationId,
          status: "FAILED",
          provider: "openai",
          model: process.env.OPENAI_RECRUITING_MODEL || "gpt-5.6-sol",
          promptVersion:
            process.env.OPENAI_RECRUITING_PROMPT_VERSION || "recruiting-evidence-v1.0.0",
          errorCode: error instanceof Error ? error.name : "PROVIDER_ERROR",
          completedAt: new Date(),
        },
      });
    });
    throw new AppError(
      "AI_PROVIDER_UNAVAILABLE",
      "Candidate evidence analysis is temporarily unavailable; no decision was made.",
      503,
    );
  }

  return withTenant(principal.tenantId, async (transaction) => {
    const run = await transaction.candidateEvidenceRun.create({
      data: {
        tenantId: principal.tenantId,
        applicationId,
        status: "SUCCEEDED",
        provider: providerMetadata.provider,
        model: providerMetadata.model,
        promptVersion: providerMetadata.promptVersion,
        inputTokens: providerMetadata.usage.inputTokens,
        outputTokens: providerMetadata.usage.outputTokens,
        costMicros: costMicros(providerMetadata.usage),
        latencyMs: providerMetadata.latencyMs,
        warnings: matrix.warnings,
        completedAt: new Date(),
      },
    });
    for (const finding of matrix.findings) {
      await transaction.candidateEvidenceFinding.create({
        data: {
          tenantId: principal.tenantId,
          runId: run.id,
          criterionId: finding.criterionId,
          decision: finding.decision,
          rationale: finding.rationale,
          confidence: finding.confidence,
          citations: {
            create: finding.citations.map((citation, index) => ({
              tenantId: principal.tenantId,
              segmentId: citation.segmentId,
              excerpt: citation.excerpt,
              rank: index + 1,
            })),
          },
        },
      });
    }
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.evidence.generated",
        entityType: "CandidateEvidenceRun",
        entityId: run.id,
        source: providerMetadata.provider === "openai" ? "AI" : "SYSTEM",
        metadata: {
          applicationId,
          provider: providerMetadata.provider,
          model: providerMetadata.model,
          promptVersion: providerMetadata.promptVersion,
          findingCount: matrix.findings.length,
        },
      },
    });
    await transaction.idempotencyRecord.create({
      data: {
        tenantId: principal.tenantId,
        operation: "recruiting.evidence.generate",
        key: idempotencyKey,
        requestHash: evidenceHash,
        resourceType: "CandidateEvidenceRun",
        resourceId: run.id,
        responseCode: 201,
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    return { id: run.id, matrix, replayed: false as const };
  });
}

export async function reviewCandidateFinding(
  principal: Principal,
  findingId: string,
  rawInput: unknown,
) {
  const input = reviewInput.parse(rawInput);
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const finding = await transaction.candidateEvidenceFinding.findFirst({
      where: { id: findingId, tenantId: principal.tenantId },
      include: { review: true },
    });
    if (!finding) {
      throw new AppError("FINDING_NOT_FOUND", "The evidence finding was not found.", 404);
    }
    const review = await transaction.screeningReview.upsert({
      where: { tenantId_findingId: { tenantId: principal.tenantId, findingId } },
      update: {
        reviewerUserId: principal.actorUserId,
        decision: input.decision,
        overrideDecision: input.decision === "OVERRIDDEN" ? input.overrideDecision : null,
        reason: input.reason,
      },
      create: {
        tenantId: principal.tenantId,
        findingId,
        reviewerUserId: principal.actorUserId,
        decision: input.decision,
        overrideDecision: input.decision === "OVERRIDDEN" ? input.overrideDecision : null,
        reason: input.reason,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.evidence.reviewed",
        entityType: "CandidateEvidenceFinding",
        entityId: findingId,
        source: "USER",
        previous: finding.review
          ? {
              decision: finding.review.decision,
              overrideDecision: finding.review.overrideDecision,
            }
          : Prisma.JsonNull,
        next: {
          decision: review.decision,
          overrideDecision: review.overrideDecision,
          reason: review.reason,
        },
      },
    });
    return review;
  });
}

export async function createRecruitingConnection(
  principal: Principal,
  rawInput: unknown,
) {
  const input = connectionInput.parse(rawInput);
  if (["INDEED", "LINKEDIN"].includes(input.provider) && !input.partnerApproved) {
    throw new AppError(
      "PARTNER_APPROVAL_REQUIRED",
      `${input.provider} must be partner-approved before activation.`,
      422,
    );
  }
  return withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const connection = await transaction.recruitingConnection.create({
      data: {
        tenantId: principal.tenantId,
        provider: input.provider,
        name: input.name,
        state: ["CSV", "GENERIC_WEBHOOK"].includes(input.provider) ? "ACTIVE" : "DRAFT",
        credentialsCiphertext: input.apiKey ? encryptCredential(input.apiKey) : null,
        config: {
          partnerApproved: input.partnerApproved,
          mode: input.mode,
          credentialsLocation: "managed-secret-store",
        },
      },
      select: { id: true, provider: true, name: true, state: true, config: true },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.connection.created",
        entityType: "RecruitingConnection",
        entityId: connection.id,
        source: "USER",
        next: {
          provider: connection.provider,
          name: connection.name,
          state: connection.state,
        },
      },
    });
    return connection;
  });
}

export async function testRecruitingConnection(
  principal: Principal,
  connectionId: string,
) {
  const connection = await withTenant(principal.tenantId, async (transaction) => {
    await requireRecruitingEnabled(transaction, principal.tenantId);
    const found = await transaction.recruitingConnection.findFirst({
      where: { id: connectionId, tenantId: principal.tenantId },
    });
    if (!found) {
      throw new AppError("CONNECTION_NOT_FOUND", "The recruiting connection was not found.", 404);
    }
    return found;
  });

  let healthy = false;
  let detail = "";
  let errorCode: string | null = null;
  try {
    if (connection.provider === "CSV") {
      healthy = true;
      detail = "CSV import validation is available.";
    } else if (connection.provider === "GENERIC_WEBHOOK") {
      healthy = Boolean(process.env.CATALYST_RECRUITING_WEBHOOK_SECRET);
      detail = healthy
        ? "HMAC-signed recruiting webhooks are configured."
        : "Configure CATALYST_RECRUITING_WEBHOOK_SECRET.";
      if (!healthy) errorCode = "WEBHOOK_SECRET_MISSING";
    } else if (connection.provider === "GREENHOUSE" || connection.provider === "LEVER") {
      if (!connection.credentialsCiphertext) {
        healthy = false;
        detail = "Add a managed API credential before testing this connection.";
        errorCode = "ATS_CREDENTIAL_MISSING";
      } else {
        const apiKey = decryptCredential(connection.credentialsCiphertext);
        const endpoint =
          connection.provider === "GREENHOUSE"
            ? "https://harvest.greenhouse.io/v1/users?per_page=1"
            : "https://api.lever.co/v1/users?limit=1";
        const response = await fetch(endpoint, {
          headers: {
            Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(7_000),
        });
        healthy = response.ok;
        detail = healthy
          ? `${connection.provider} authenticated successfully.`
          : `${connection.provider} returned HTTP ${response.status}.`;
        if (!healthy) errorCode = `ATS_HTTP_${response.status}`;
      }
    } else {
      detail = `${connection.provider} requires partner approval and a certified adapter.`;
      errorCode = "PARTNER_ADAPTER_UNAVAILABLE";
    }
  } catch (error) {
    errorCode = error instanceof Error ? error.name : "CONNECTION_TEST_FAILED";
    detail = "The connection test failed without importing candidate data.";
  }

  return withTenant(principal.tenantId, async (transaction) => {
    const updated = await transaction.recruitingConnection.update({
      where: { id: connection.id },
      data: {
        state: healthy ? "ACTIVE" : "DEGRADED",
        lastHealthyAt: healthy ? new Date() : connection.lastHealthyAt,
        lastErrorCode: errorCode,
      },
      select: {
        id: true,
        provider: true,
        name: true,
        state: true,
        lastHealthyAt: true,
        lastErrorCode: true,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.connection.tested",
        entityType: "RecruitingConnection",
        entityId: connection.id,
        source: "USER",
        metadata: { healthy, errorCode },
      },
    });
    return { ...updated, healthy, detail };
  });
}

export async function previewHiringHandoff(
  principal: Principal,
  applicationId: string,
  rawInput: unknown,
  idempotencyKey: string,
) {
  const input = handoffInput.parse(rawInput);
  const hash = requestHash(input);
  return withTenant(principal.tenantId, async (transaction) => {
    const tenant = await requireRecruitingEnabled(transaction, principal.tenantId);
    if (!tenant.recruitingSafeActionsEnabled) {
      throw new AppError(
        "RECRUITING_SAFE_ACTIONS_DISABLED",
        "Recruiting safe actions are not enabled.",
        422,
      );
    }
    const existing = await transaction.idempotencyRecord.findUnique({
      where: {
        tenantId_operation_key: {
          tenantId: principal.tenantId,
          operation: "recruiting.handoff.preview",
          key: idempotencyKey,
        },
      },
    });
    if (existing) {
      if (existing.requestHash !== hash) {
        throw new AppError(
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was used with different input.",
          409,
        );
      }
      return { id: existing.resourceId, replayed: true };
    }
    const [application, template, department, location] = await Promise.all([
      transaction.application.findFirst({
        where: { id: applicationId, tenantId: principal.tenantId, stage: "HIRED" },
        include: { hiringHandoff: true },
      }),
      transaction.templateVersion.findFirst({
        where: {
          id: input.templateVersionId,
          tenantId: principal.tenantId,
          state: "PUBLISHED",
        },
      }),
      transaction.department.findFirst({
        where: { id: input.departmentId, tenantId: principal.tenantId, active: true },
      }),
      transaction.location.findFirst({
        where: { id: input.locationId, tenantId: principal.tenantId, active: true },
      }),
    ]);
    if (!application) {
      throw new AppError(
        "HIRED_APPLICATION_REQUIRED",
        "Only an application marked HIRED by the source ATS can enter onboarding.",
        422,
      );
    }
    if (!template || !department || !location) {
      throw new AppError(
        "HANDOFF_CONFIGURATION_INVALID",
        "Select an available department, location, and published workflow.",
        422,
      );
    }
    if (application.hiringHandoff) {
      throw new AppError("HANDOFF_EXISTS", "This application already has a handoff.", 409);
    }
    const handoff = await transaction.hiringHandoff.create({
      data: {
        tenantId: principal.tenantId,
        applicationId,
        workflowTemplateVersionId: template.id,
        status: "PREVIEWED",
        proposedEmployee: json(input),
        idempotencyKey,
      },
    });
    const approval = await transaction.recruitingApproval.create({
      data: {
        tenantId: principal.tenantId,
        applicationId,
        type: "OFFER_TO_ONBOARDING",
        status: "PROPOSED",
        requestedByUserId: principal.actorUserId,
        payload: { handoffId: handoff.id },
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    await transaction.idempotencyRecord.create({
      data: {
        tenantId: principal.tenantId,
        operation: "recruiting.handoff.preview",
        key: idempotencyKey,
        requestHash: hash,
        resourceType: "HiringHandoff",
        resourceId: handoff.id,
        responseCode: 201,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.handoff.proposed",
        entityType: "HiringHandoff",
        entityId: handoff.id,
        source: "USER",
        metadata: { applicationId, approvalId: approval.id, templateVersionId: template.id },
      },
    });
    return { id: handoff.id, approvalId: approval.id, replayed: false };
  });
}

export async function decideRecruitingApproval(
  principal: Principal,
  approvalId: string,
  rawInput: unknown,
) {
  const input = approvalDecisionInput.parse(rawInput);
  const approved = await withTenant(principal.tenantId, async (transaction) => {
    const tenant = await requireRecruitingEnabled(transaction, principal.tenantId);
    if (!tenant.recruitingSafeActionsEnabled) {
      throw new AppError(
        "RECRUITING_SAFE_ACTIONS_DISABLED",
        "Recruiting safe actions are not enabled.",
        422,
      );
    }
    const approval = await transaction.recruitingApproval.findFirst({
      where: {
        id: approvalId,
        tenantId: principal.tenantId,
        status: "PROPOSED",
        version: input.expectedVersion,
        expiresAt: { gt: new Date() },
      },
    });
    if (!approval) {
      throw new AppError(
        "APPROVAL_VERSION_CONFLICT",
        "The approval changed or expired; refresh and try again.",
        409,
      );
    }
    const payload = approval.payload as { handoffId?: string };
    if (approval.type !== "OFFER_TO_ONBOARDING" || !payload.handoffId) {
      throw new AppError("APPROVAL_NOT_EXECUTABLE", "This approval cannot be executed here.", 422);
    }
    if (input.decision === "REJECT") {
      await Promise.all([
        transaction.recruitingApproval.update({
          where: { id: approval.id },
          data: {
            status: "REJECTED",
            reason: input.reason,
            decidedByUserId: principal.actorUserId,
            decidedAt: new Date(),
            version: { increment: 1 },
          },
        }),
        transaction.hiringHandoff.update({
          where: { id: payload.handoffId },
          data: { status: "CANCELLED" },
        }),
      ]);
      await transaction.auditEvent.create({
        data: {
          tenantId: principal.tenantId,
          actorUserId: principal.actorUserId,
          eventType: "recruiting.handoff.rejected",
          entityType: "RecruitingApproval",
          entityId: approval.id,
          source: "USER",
          metadata: { reason: input.reason },
        },
      });
      return { rejected: true as const };
    }
    const handoff = await transaction.hiringHandoff.findFirst({
      where: { id: payload.handoffId, tenantId: principal.tenantId },
    });
    if (!handoff) {
      throw new AppError("HANDOFF_NOT_FOUND", "The hiring handoff was not found.", 404);
    }
    const proposed = handoffInput.parse(handoff.proposedEmployee);
    let employeeId = handoff.employeeId;
    if (!employeeId) {
      const employee = await transaction.employee.create({
        data: {
          tenantId: principal.tenantId,
          firstName: proposed.firstName,
          lastName: proposed.lastName,
          personalEmail: proposed.personalEmail || null,
          position: proposed.position,
          startDate: new Date(`${proposed.startDate}T00:00:00.000Z`),
          departmentId: proposed.departmentId,
          locationId: proposed.locationId,
          employmentType: proposed.employmentType,
          workArrangement: proposed.workArrangement,
        },
      });
      employeeId = employee.id;
      await transaction.hiringHandoff.update({
        where: { id: handoff.id },
        data: { employeeId, status: "APPROVED" },
      });
    }
    await transaction.recruitingApproval.update({
      where: { id: approval.id },
      data: {
        status: "APPROVED",
        reason: input.reason,
        decidedByUserId: principal.actorUserId,
        decidedAt: new Date(),
        version: { increment: 1 },
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.handoff.approved",
        entityType: "RecruitingApproval",
        entityId: approval.id,
        source: "USER",
        metadata: { handoffId: handoff.id, employeeId },
      },
    });
    return {
      rejected: false as const,
      employeeId,
      templateVersionId: proposed.templateVersionId,
      handoffId: handoff.id,
    };
  });

  if (approved.rejected) return { status: "REJECTED" as const };
  const workflow = await launchEmployeeWorkflow(
    principal,
    {
      employeeId: approved.employeeId,
      templateVersionId: approved.templateVersionId,
    },
    `recruiting-handoff-${approved.handoffId}`,
  );
  await withTenant(principal.tenantId, async (transaction) => {
    await Promise.all([
      transaction.recruitingApproval.update({
        where: { id: approvalId },
        data: { status: "EXECUTED", executedAt: new Date() },
      }),
      transaction.hiringHandoff.update({
        where: { id: approved.handoffId },
        data: { status: "EXECUTED", executedAt: new Date() },
      }),
    ]);
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "recruiting.handoff.executed",
        entityType: "HiringHandoff",
        entityId: approved.handoffId,
        source: "SYSTEM",
        metadata: { employeeId: approved.employeeId, workflowId: workflow.id },
      },
    });
  });
  return { status: "EXECUTED" as const, employeeId: approved.employeeId, workflowId: workflow.id };
}

function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.CATALYST_RECRUITING_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(signature);
  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}

export async function ingestRecruitingWebhook(input: {
  tenantId: string;
  connectionId: string;
  rawBody: string;
  signature: string | null;
}) {
  if (!verifyWebhookSignature(input.rawBody, input.signature)) {
    throw new AppError("INVALID_WEBHOOK_SIGNATURE", "Webhook signature verification failed.", 422);
  }
  const payload = z.object({
    eventId: z.string().trim().min(1).max(240),
    eventType: z.string().trim().min(1).max(120),
    applications: z.array(importApplicationInput.omit({ connectionId: true })).min(1).max(250),
  }).parse(JSON.parse(input.rawBody));
  return withTenant(input.tenantId, async (transaction) => {
    const connection = await transaction.recruitingConnection.findFirst({
      where: { id: input.connectionId, tenantId: input.tenantId, state: "ACTIVE" },
    });
    if (!connection) {
      throw new AppError("CONNECTION_NOT_FOUND", "The active recruiting connection was not found.", 404);
    }
    const payloadDigest = requestHash(payload);
    const existing = await transaction.recruitingIntegrationEvent.findUnique({
      where: {
        tenantId_provider_providerEventId: {
          tenantId: input.tenantId,
          provider: connection.provider,
          providerEventId: payload.eventId,
        },
      },
    });
    if (existing) return { duplicate: true, imported: 0 };
    const event = await transaction.recruitingIntegrationEvent.create({
      data: {
        tenantId: input.tenantId,
        connectionId: connection.id,
        provider: connection.provider,
        providerEventId: payload.eventId,
        eventType: payload.eventType,
        payloadHash: payloadDigest,
        status: "RECEIVED",
      },
    });
    let imported = 0;
    try {
      for (const item of payload.applications) {
        if (item.sourceProvider !== connection.provider) {
          throw new AppError(
            "WEBHOOK_PROVIDER_MISMATCH",
            "Webhook application provider does not match the connection.",
            422,
          );
        }
        await upsertApplication(transaction, input.tenantId, {
          ...item,
          connectionId: connection.id,
        });
        imported += 1;
      }
      await transaction.recruitingIntegrationEvent.update({
        where: { id: event.id },
        data: { status: "PROCESSED", processedAt: new Date() },
      });
      await transaction.auditEvent.create({
        data: {
          tenantId: input.tenantId,
          eventType: "recruiting.webhook.processed",
          entityType: "RecruitingIntegrationEvent",
          entityId: event.id,
          source: "INTEGRATION",
          metadata: { provider: connection.provider, imported },
        },
      });
      return { duplicate: false, imported };
    } catch (error) {
      await transaction.recruitingIntegrationEvent.update({
        where: { id: event.id },
        data: {
          status: "FAILED",
          errorCode: error instanceof Error ? error.name : "WEBHOOK_PROCESSING_FAILED",
          processedAt: new Date(),
        },
      });
      throw error;
    }
  });
}

export function normalizedApplicationToImport(
  application: NormalizedApplication,
  requisitionId: string,
  connectionId: string | null,
) {
  return importApplicationInput.parse({
    requisitionId,
    connectionId,
    sourceProvider: application.source,
    externalCandidateId: application.externalCandidateId,
    externalApplicationId: application.externalApplicationId,
    sourceLabel: application.source,
    displayName: `${application.firstName} ${application.lastName}`.trim(),
    email: application.email,
    stage: application.stage,
    appliedAt: application.appliedAt,
    resumeText: application.resume?.text ?? null,
    resumeFileName: application.resume?.fileName ?? "resume.txt",
  });
}
