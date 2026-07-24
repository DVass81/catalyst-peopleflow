-- Recruiting intelligence remains separate from employee records until an
-- authorized offer-to-onboarding handoff is executed.
ALTER TABLE "Tenant"
  ADD COLUMN "recruitingIntelligenceEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recruitingSafeActionsEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "RecruitingProvider" AS ENUM (
  'GENERIC_WEBHOOK','GREENHOUSE','LEVER','CSV','INDEED','LINKEDIN'
);
CREATE TYPE "RecruitingConnectionState" AS ENUM (
  'DRAFT','ACTIVE','DEGRADED','DISCONNECTED'
);
CREATE TYPE "RequisitionState" AS ENUM ('OPEN','PAUSED','CLOSED');
CREATE TYPE "CriterionImportance" AS ENUM ('REQUIRED','PREFERRED');
CREATE TYPE "ApplicationStage" AS ENUM (
  'NEW','REVIEW','INTERVIEW','OFFER','HIRED','REJECTED','WITHDRAWN'
);
CREATE TYPE "CandidateDocumentType" AS ENUM (
  'RESUME','COVER_LETTER','CERTIFICATION','LICENSE','OTHER'
);
CREATE TYPE "CandidateDocumentState" AS ENUM (
  'PROCESSING','READY','FAILED','QUARANTINED'
);
CREATE TYPE "EvidenceDecision" AS ENUM ('MEETS','DOES_NOT_MEET','UNCLEAR');
CREATE TYPE "EvidenceRunStatus" AS ENUM ('RUNNING','SUCCEEDED','FAILED');
CREATE TYPE "ScreeningReviewDecision" AS ENUM (
  'CONFIRMED','OVERRIDDEN','NEEDS_MORE_INFO'
);
CREATE TYPE "InterviewPlanState" AS ENUM (
  'DRAFT','APPROVED','COMPLETED','CANCELLED'
);
CREATE TYPE "IntegrationEventStatus" AS ENUM (
  'RECEIVED','PROCESSED','FAILED','DUPLICATE'
);
CREATE TYPE "RecruitingApprovalType" AS ENUM (
  'CANDIDATE_STAGE_CHANGE','OFFER_TO_ONBOARDING','OUTBOUND_COMMUNICATION'
);
CREATE TYPE "RecruitingApprovalStatus" AS ENUM (
  'PROPOSED','APPROVED','REJECTED','EXECUTED','EXPIRED','FAILED'
);
CREATE TYPE "HiringHandoffStatus" AS ENUM (
  'PREVIEWED','APPROVED','EXECUTED','CANCELLED','FAILED'
);

CREATE TABLE "RecruitingConnection" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "provider" "RecruitingProvider" NOT NULL,
  "name" TEXT NOT NULL,
  "state" "RecruitingConnectionState" NOT NULL DEFAULT 'DRAFT',
  "credentialsCiphertext" TEXT,
  "config" JSONB NOT NULL,
  "cursor" TEXT,
  "lastHealthyAt" TIMESTAMPTZ,
  "lastErrorCode" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "RecruitingConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JobRequisition" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "externalId" TEXT,
  "sourceProvider" "RecruitingProvider" NOT NULL,
  "title" TEXT NOT NULL,
  "departmentName" TEXT NOT NULL,
  "locationName" TEXT NOT NULL,
  "employmentType" TEXT NOT NULL,
  "state" "RequisitionState" NOT NULL DEFAULT 'OPEN',
  "description" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "openedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "JobRequisition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QualificationCriterion" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "requisitionId" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "importance" "CriterionImportance" NOT NULL,
  "sortOrder" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "QualificationCriterion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Candidate" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "externalCandidateId" TEXT NOT NULL,
  "sourceProvider" "RecruitingProvider" NOT NULL,
  "displayName" TEXT NOT NULL,
  "emailHash" TEXT,
  "profileCiphertext" TEXT,
  "retentionExpiresAt" TIMESTAMPTZ NOT NULL,
  "consentRecordedAt" TIMESTAMPTZ,
  "anonymizedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Application" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "connectionId" UUID,
  "requisitionId" UUID NOT NULL,
  "candidateId" UUID NOT NULL,
  "externalApplicationId" TEXT NOT NULL,
  "sourceProvider" "RecruitingProvider" NOT NULL,
  "sourceLabel" TEXT NOT NULL,
  "stage" "ApplicationStage" NOT NULL DEFAULT 'NEW',
  "version" INTEGER NOT NULL DEFAULT 1,
  "appliedAt" TIMESTAMPTZ NOT NULL,
  "lastSyncedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CandidateDocument" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "candidateId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "type" "CandidateDocumentType" NOT NULL,
  "state" "CandidateDocumentState" NOT NULL DEFAULT 'PROCESSING',
  "sourceFileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "checksumSha256" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "warnings" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "CandidateDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CandidateDocumentSegment" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "ordinal" INTEGER NOT NULL,
  "heading" TEXT,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CandidateDocumentSegment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CandidateEvidenceRun" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "status" "EvidenceRunStatus" NOT NULL DEFAULT 'RUNNING',
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "promptVersion" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL DEFAULT 0,
  "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "costMicros" INTEGER NOT NULL DEFAULT 0,
  "latencyMs" INTEGER NOT NULL DEFAULT 0,
  "warnings" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "errorCode" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ,
  CONSTRAINT "CandidateEvidenceRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CandidateEvidenceFinding" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "runId" UUID NOT NULL,
  "criterionId" UUID NOT NULL,
  "decision" "EvidenceDecision" NOT NULL,
  "rationale" TEXT NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CandidateEvidenceFinding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CandidateEvidenceFinding_confidence_check" CHECK ("confidence" >= 0 AND "confidence" <= 1)
);

CREATE TABLE "CandidateEvidenceCitation" (
  "tenantId" UUID NOT NULL,
  "findingId" UUID NOT NULL,
  "segmentId" UUID NOT NULL,
  "excerpt" TEXT NOT NULL,
  "rank" INTEGER NOT NULL,
  CONSTRAINT "CandidateEvidenceCitation_pkey" PRIMARY KEY ("tenantId","findingId","segmentId")
);

CREATE TABLE "ScreeningReview" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "findingId" UUID NOT NULL,
  "reviewerUserId" UUID NOT NULL,
  "decision" "ScreeningReviewDecision" NOT NULL,
  "overrideDecision" "EvidenceDecision",
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "ScreeningReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ScreeningReview_override_check" CHECK (
    ("decision" = 'OVERRIDDEN' AND "overrideDecision" IS NOT NULL)
    OR ("decision" <> 'OVERRIDDEN' AND "overrideDecision" IS NULL)
  )
);

CREATE TABLE "InterviewPlan" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "requisitionId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "state" "InterviewPlanState" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "kit" JSONB NOT NULL,
  "scheduledStart" TIMESTAMPTZ,
  "scheduledEnd" TIMESTAMPTZ,
  "approvedByUserId" UUID,
  "approvedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "InterviewPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RecruitingIntegrationEvent" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "connectionId" UUID,
  "applicationId" UUID,
  "provider" "RecruitingProvider" NOT NULL,
  "providerEventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "status" "IntegrationEventStatus" NOT NULL DEFAULT 'RECEIVED',
  "payloadHash" TEXT NOT NULL,
  "payloadCiphertext" TEXT,
  "errorCode" TEXT,
  "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMPTZ,
  CONSTRAINT "RecruitingIntegrationEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RecruitingApproval" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "type" "RecruitingApprovalType" NOT NULL,
  "status" "RecruitingApprovalStatus" NOT NULL DEFAULT 'PROPOSED',
  "requestedByUserId" UUID,
  "decidedByUserId" UUID,
  "payload" JSONB NOT NULL,
  "reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "decidedAt" TIMESTAMPTZ,
  "executedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "RecruitingApproval_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HiringHandoff" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "employeeId" UUID,
  "workflowTemplateVersionId" UUID NOT NULL,
  "status" "HiringHandoffStatus" NOT NULL DEFAULT 'PREVIEWED',
  "proposedEmployee" JSONB NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  "executedAt" TIMESTAMPTZ,
  CONSTRAINT "HiringHandoff_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecruitingConnection_tenantId_provider_name_key" ON "RecruitingConnection"("tenantId","provider","name");
CREATE UNIQUE INDEX "RecruitingConnection_tenantId_id_key" ON "RecruitingConnection"("tenantId","id");
CREATE INDEX "RecruitingConnection_tenantId_state_provider_idx" ON "RecruitingConnection"("tenantId","state","provider");
CREATE UNIQUE INDEX "JobRequisition_tenantId_id_key" ON "JobRequisition"("tenantId","id");
CREATE UNIQUE INDEX "JobRequisition_tenantId_sourceProvider_externalId_key" ON "JobRequisition"("tenantId","sourceProvider","externalId");
CREATE INDEX "JobRequisition_tenantId_state_openedAt_idx" ON "JobRequisition"("tenantId","state","openedAt" DESC);
CREATE UNIQUE INDEX "QualificationCriterion_tenantId_requisitionId_key_key" ON "QualificationCriterion"("tenantId","requisitionId","key");
CREATE UNIQUE INDEX "QualificationCriterion_tenantId_id_key" ON "QualificationCriterion"("tenantId","id");
CREATE INDEX "QualificationCriterion_tenantId_requisitionId_sortOrder_idx" ON "QualificationCriterion"("tenantId","requisitionId","sortOrder");
CREATE UNIQUE INDEX "Candidate_tenantId_sourceProvider_externalCandidateId_key" ON "Candidate"("tenantId","sourceProvider","externalCandidateId");
CREATE UNIQUE INDEX "Candidate_tenantId_id_key" ON "Candidate"("tenantId","id");
CREATE INDEX "Candidate_tenantId_retentionExpiresAt_idx" ON "Candidate"("tenantId","retentionExpiresAt");
CREATE INDEX "Candidate_tenantId_emailHash_idx" ON "Candidate"("tenantId","emailHash");
CREATE UNIQUE INDEX "Application_tenantId_sourceProvider_externalApplicationId_key" ON "Application"("tenantId","sourceProvider","externalApplicationId");
CREATE UNIQUE INDEX "Application_tenantId_id_key" ON "Application"("tenantId","id");
CREATE INDEX "Application_tenantId_requisitionId_stage_idx" ON "Application"("tenantId","requisitionId","stage");
CREATE INDEX "Application_tenantId_candidateId_appliedAt_idx" ON "Application"("tenantId","candidateId","appliedAt" DESC);
CREATE UNIQUE INDEX "CandidateDocument_tenantId_checksumSha256_key" ON "CandidateDocument"("tenantId","checksumSha256");
CREATE UNIQUE INDEX "CandidateDocument_tenantId_id_key" ON "CandidateDocument"("tenantId","id");
CREATE INDEX "CandidateDocument_tenantId_applicationId_state_idx" ON "CandidateDocument"("tenantId","applicationId","state");
CREATE UNIQUE INDEX "CandidateDocumentSegment_tenantId_documentId_ordinal_key" ON "CandidateDocumentSegment"("tenantId","documentId","ordinal");
CREATE UNIQUE INDEX "CandidateDocumentSegment_tenantId_id_key" ON "CandidateDocumentSegment"("tenantId","id");
CREATE INDEX "CandidateDocumentSegment_tenantId_documentId_idx" ON "CandidateDocumentSegment"("tenantId","documentId");
CREATE UNIQUE INDEX "CandidateEvidenceRun_tenantId_id_key" ON "CandidateEvidenceRun"("tenantId","id");
CREATE INDEX "CandidateEvidenceRun_tenantId_applicationId_createdAt_idx" ON "CandidateEvidenceRun"("tenantId","applicationId","createdAt" DESC);
CREATE INDEX "CandidateEvidenceRun_tenantId_status_createdAt_idx" ON "CandidateEvidenceRun"("tenantId","status","createdAt");
CREATE UNIQUE INDEX "CandidateEvidenceFinding_tenantId_runId_criterionId_key" ON "CandidateEvidenceFinding"("tenantId","runId","criterionId");
CREATE UNIQUE INDEX "CandidateEvidenceFinding_tenantId_id_key" ON "CandidateEvidenceFinding"("tenantId","id");
CREATE INDEX "CandidateEvidenceFinding_tenantId_criterionId_decision_idx" ON "CandidateEvidenceFinding"("tenantId","criterionId","decision");
CREATE INDEX "CandidateEvidenceCitation_tenantId_segmentId_idx" ON "CandidateEvidenceCitation"("tenantId","segmentId");
CREATE UNIQUE INDEX "ScreeningReview_tenantId_findingId_key" ON "ScreeningReview"("tenantId","findingId");
CREATE UNIQUE INDEX "ScreeningReview_tenantId_id_key" ON "ScreeningReview"("tenantId","id");
CREATE INDEX "ScreeningReview_tenantId_reviewerUserId_createdAt_idx" ON "ScreeningReview"("tenantId","reviewerUserId","createdAt" DESC);
CREATE UNIQUE INDEX "InterviewPlan_tenantId_id_key" ON "InterviewPlan"("tenantId","id");
CREATE UNIQUE INDEX "InterviewPlan_tenantId_applicationId_key" ON "InterviewPlan"("tenantId","applicationId");
CREATE INDEX "InterviewPlan_tenantId_state_scheduledStart_idx" ON "InterviewPlan"("tenantId","state","scheduledStart");
CREATE UNIQUE INDEX "RecruitingIntegrationEvent_tenantId_provider_providerEventId_key" ON "RecruitingIntegrationEvent"("tenantId","provider","providerEventId");
CREATE UNIQUE INDEX "RecruitingIntegrationEvent_tenantId_id_key" ON "RecruitingIntegrationEvent"("tenantId","id");
CREATE INDEX "RecruitingIntegrationEvent_tenantId_status_receivedAt_idx" ON "RecruitingIntegrationEvent"("tenantId","status","receivedAt");
CREATE UNIQUE INDEX "RecruitingApproval_tenantId_id_key" ON "RecruitingApproval"("tenantId","id");
CREATE INDEX "RecruitingApproval_tenantId_status_expiresAt_idx" ON "RecruitingApproval"("tenantId","status","expiresAt");
CREATE INDEX "RecruitingApproval_tenantId_applicationId_type_idx" ON "RecruitingApproval"("tenantId","applicationId","type");
CREATE UNIQUE INDEX "HiringHandoff_tenantId_applicationId_key" ON "HiringHandoff"("tenantId","applicationId");
CREATE UNIQUE INDEX "HiringHandoff_tenantId_employeeId_key" ON "HiringHandoff"("tenantId","employeeId");
CREATE UNIQUE INDEX "HiringHandoff_tenantId_idempotencyKey_key" ON "HiringHandoff"("tenantId","idempotencyKey");
CREATE UNIQUE INDEX "HiringHandoff_tenantId_id_key" ON "HiringHandoff"("tenantId","id");
CREATE INDEX "HiringHandoff_tenantId_status_createdAt_idx" ON "HiringHandoff"("tenantId","status","createdAt");

ALTER TABLE "RecruitingConnection" ADD CONSTRAINT "RecruitingConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JobRequisition" ADD CONSTRAINT "JobRequisition_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QualificationCriterion" ADD CONSTRAINT "QualificationCriterion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QualificationCriterion" ADD CONSTRAINT "QualificationCriterion_tenantId_requisitionId_fkey" FOREIGN KEY ("tenantId","requisitionId") REFERENCES "JobRequisition"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Application" ADD CONSTRAINT "Application_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Application" ADD CONSTRAINT "Application_tenantId_connectionId_fkey" FOREIGN KEY ("tenantId","connectionId") REFERENCES "RecruitingConnection"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Application" ADD CONSTRAINT "Application_tenantId_requisitionId_fkey" FOREIGN KEY ("tenantId","requisitionId") REFERENCES "JobRequisition"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Application" ADD CONSTRAINT "Application_tenantId_candidateId_fkey" FOREIGN KEY ("tenantId","candidateId") REFERENCES "Candidate"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDocument" ADD CONSTRAINT "CandidateDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDocument" ADD CONSTRAINT "CandidateDocument_tenantId_candidateId_fkey" FOREIGN KEY ("tenantId","candidateId") REFERENCES "Candidate"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDocument" ADD CONSTRAINT "CandidateDocument_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDocumentSegment" ADD CONSTRAINT "CandidateDocumentSegment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDocumentSegment" ADD CONSTRAINT "CandidateDocumentSegment_tenantId_documentId_fkey" FOREIGN KEY ("tenantId","documentId") REFERENCES "CandidateDocument"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceRun" ADD CONSTRAINT "CandidateEvidenceRun_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceRun" ADD CONSTRAINT "CandidateEvidenceRun_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceFinding" ADD CONSTRAINT "CandidateEvidenceFinding_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceFinding" ADD CONSTRAINT "CandidateEvidenceFinding_tenantId_runId_fkey" FOREIGN KEY ("tenantId","runId") REFERENCES "CandidateEvidenceRun"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceFinding" ADD CONSTRAINT "CandidateEvidenceFinding_tenantId_criterionId_fkey" FOREIGN KEY ("tenantId","criterionId") REFERENCES "QualificationCriterion"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceCitation" ADD CONSTRAINT "CandidateEvidenceCitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceCitation" ADD CONSTRAINT "CandidateEvidenceCitation_tenantId_findingId_fkey" FOREIGN KEY ("tenantId","findingId") REFERENCES "CandidateEvidenceFinding"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateEvidenceCitation" ADD CONSTRAINT "CandidateEvidenceCitation_tenantId_segmentId_fkey" FOREIGN KEY ("tenantId","segmentId") REFERENCES "CandidateDocumentSegment"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScreeningReview" ADD CONSTRAINT "ScreeningReview_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScreeningReview" ADD CONSTRAINT "ScreeningReview_tenantId_findingId_fkey" FOREIGN KEY ("tenantId","findingId") REFERENCES "CandidateEvidenceFinding"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScreeningReview" ADD CONSTRAINT "ScreeningReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InterviewPlan" ADD CONSTRAINT "InterviewPlan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InterviewPlan" ADD CONSTRAINT "InterviewPlan_tenantId_requisitionId_fkey" FOREIGN KEY ("tenantId","requisitionId") REFERENCES "JobRequisition"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InterviewPlan" ADD CONSTRAINT "InterviewPlan_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InterviewPlan" ADD CONSTRAINT "InterviewPlan_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RecruitingIntegrationEvent" ADD CONSTRAINT "RecruitingIntegrationEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecruitingIntegrationEvent" ADD CONSTRAINT "RecruitingIntegrationEvent_tenantId_connectionId_fkey" FOREIGN KEY ("tenantId","connectionId") REFERENCES "RecruitingConnection"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecruitingIntegrationEvent" ADD CONSTRAINT "RecruitingIntegrationEvent_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecruitingApproval" ADD CONSTRAINT "RecruitingApproval_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecruitingApproval" ADD CONSTRAINT "RecruitingApproval_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecruitingApproval" ADD CONSTRAINT "RecruitingApproval_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RecruitingApproval" ADD CONSTRAINT "RecruitingApproval_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HiringHandoff" ADD CONSTRAINT "HiringHandoff_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HiringHandoff" ADD CONSTRAINT "HiringHandoff_tenantId_applicationId_fkey" FOREIGN KEY ("tenantId","applicationId") REFERENCES "Application"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HiringHandoff" ADD CONSTRAINT "HiringHandoff_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId","employeeId") REFERENCES "Employee"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HiringHandoff" ADD CONSTRAINT "HiringHandoff_tenantId_workflowTemplateVersionId_fkey" FOREIGN KEY ("tenantId","workflowTemplateVersionId") REFERENCES "TemplateVersion"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'RecruitingConnection','JobRequisition','QualificationCriterion',
    'Candidate','Application','CandidateDocument','CandidateDocumentSegment',
    'CandidateEvidenceRun','CandidateEvidenceFinding','CandidateEvidenceCitation',
    'ScreeningReview','InterviewPlan','RecruitingIntegrationEvent',
    'RecruitingApproval','HiringHandoff'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant_id()) WITH CHECK ("tenantId" = app_current_tenant_id())',
      table_name
    );
  END LOOP;
END $$;
