-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TemplateState" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "WorkflowState" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('BLOCKED', 'READY', 'IN_PROGRESS', 'PENDING_APPROVAL', 'COMPLETED', 'SKIPPED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AuditSource" AS ENUM ('USER', 'SYSTEM', 'INTEGRATION', 'AI');

-- CreateEnum
CREATE TYPE "PortalAccessStatus" AS ENUM ('INVITED', 'ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "KnowledgeVersionState" AS ENUM ('PROCESSING', 'READY', 'PUBLISHED', 'RETIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "ScanState" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "AIInteractionOutcome" AS ENUM ('ANSWERED', 'REFUSED', 'ESCALATED', 'ERROR');

-- CreateEnum
CREATE TYPE "AIActionType" AS ENUM ('OPEN_TASK', 'START_TASK', 'ACKNOWLEDGE_REMINDER', 'REQUEST_HELP', 'REQUEST_REASSIGNMENT');

-- CreateEnum
CREATE TYPE "AIActionStatus" AS ENUM ('PROPOSED', 'CONFIRMED', 'EXECUTED', 'REJECTED', 'EXPIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "HelpRequestType" AS ENUM ('GENERAL', 'REASSIGNMENT');

-- CreateEnum
CREATE TYPE "HelpRequestStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AutomationTrigger" AS ENUM ('WORKFLOW_LAUNCHED', 'TASK_DUE', 'START_DATE_APPROACHING', 'BLOCKER_RISK', 'START_DATE_CHANGED', 'DAILY_SUMMARY');

-- CreateEnum
CREATE TYPE "AutomationAction" AS ENUM ('ASSIGN_ROLE', 'SEND_REMINDER', 'ESCALATE', 'RESCHEDULE_NOTIFICATIONS', 'SEND_DAILY_SUMMARY');

-- CreateEnum
CREATE TYPE "AutomationRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'DEAD_LETTERED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL');

-- CreateEnum
CREATE TYPE "NotificationState" AS ENUM ('PENDING', 'SENT', 'FAILED', 'CANCELLED', 'DEAD_LETTER');

-- CreateEnum
CREATE TYPE "NotificationTemplateState" AS ENUM ('DRAFT', 'APPROVED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "Tenant" (
    "id" UUID NOT NULL,
    "clerkOrgId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/New_York',
    "brandName" TEXT NOT NULL DEFAULT 'Catalyst PeopleFlow',
    "conciergeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "safeActionsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "operationsAutopilotEnabled" BOOLEAN NOT NULL DEFAULT false,
    "aiMonthlyTokenBudget" INTEGER NOT NULL DEFAULT 250000,
    "aiTranscriptRetentionDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "clerkOrgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "system" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipRole" (
    "tenantId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "MembershipRole_pkey" PRIMARY KEY ("tenantId","membershipId","roleId")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeNumber" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "preferredName" TEXT,
    "personalEmail" TEXT,
    "position" TEXT NOT NULL,
    "departmentId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "managerName" TEXT,
    "startDate" DATE NOT NULL,
    "employmentType" TEXT NOT NULL,
    "workArrangement" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREBOARDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowTemplate" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "archivedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkflowTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateVersion" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "state" "TemplateState" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskTemplate" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "templateVersionId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "ownerRole" TEXT NOT NULL,
    "dueOffsetDays" INTEGER NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "blocking" BOOLEAN NOT NULL DEFAULT false,
    "employeeVisible" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL,
    "condition" JSONB,
    "dependencyKeys" TEXT[],

    CONSTRAINT "TaskTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowInstance" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "templateVersionId" UUID NOT NULL,
    "state" "WorkflowState" NOT NULL DEFAULT 'ACTIVE',
    "startDateAnchor" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "WorkflowInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskInstance" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "workflowInstanceId" UUID NOT NULL,
    "templateTaskKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "ownerRole" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "dueDateLocked" BOOLEAN NOT NULL DEFAULT false,
    "required" BOOLEAN NOT NULL,
    "blocking" BOOLEAN NOT NULL,
    "employeeVisible" BOOLEAN NOT NULL DEFAULT false,
    "state" "TaskState" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "completedAt" TIMESTAMPTZ,
    "completionReason" TEXT,

    CONSTRAINT "TaskInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskDependency" (
    "tenantId" UUID NOT NULL,
    "dependentId" UUID NOT NULL,
    "prerequisiteId" UUID NOT NULL,

    CONSTRAINT "TaskDependency_pkey" PRIMARY KEY ("tenantId","dependentId","prerequisiteId")
);

-- CreateTable
CREATE TABLE "TaskAssignment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "assigneeId" UUID,
    "roleKey" TEXT,
    "assignedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "actorUserId" UUID,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "source" "AuditSource" NOT NULL,
    "requestId" TEXT,
    "ipHash" TEXT,
    "previous" JSONB,
    "next" JSONB,
    "metadata" JSONB,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "responseCode" INTEGER,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeePortalAccess" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "userId" UUID,
    "status" "PortalAccessStatus" NOT NULL DEFAULT 'INVITED',
    "clerkInvitationId" TEXT,
    "invitedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EmployeePortalAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeDocument" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "employeeVisible" BOOLEAN NOT NULL DEFAULT false,
    "audienceDepartmentIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "audienceLocationIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "audienceRoleKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "retiredAt" TIMESTAMPTZ,

    CONSTRAINT "KnowledgeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeDocumentVersion" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "state" "KnowledgeVersionState" NOT NULL DEFAULT 'PROCESSING',
    "sourceFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "scanState" "ScanState" NOT NULL DEFAULT 'PENDING',
    "scanProvider" TEXT,
    "extractionErrorCode" TEXT,
    "publishedAt" TIMESTAMPTZ,
    "publishedByUserId" UUID,
    "retiredAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeDocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "heading" TEXT,
    "content" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL,
    "embedding" JSONB,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIConversation" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "portalAccessId" UUID NOT NULL,
    "title" TEXT,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIInteraction" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "actorUserId" UUID,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "questionRedacted" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "outcome" "AIInteractionOutcome" NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL,
    "reviewerFeedback" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIInteraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIInteractionCitation" (
    "tenantId" UUID NOT NULL,
    "interactionId" UUID NOT NULL,
    "chunkId" UUID NOT NULL,
    "excerpt" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "AIInteractionCitation_pkey" PRIMARY KEY ("tenantId","interactionId","chunkId")
);

-- CreateTable
CREATE TABLE "AIActionProposal" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "interactionId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "type" "AIActionType" NOT NULL,
    "status" "AIActionStatus" NOT NULL DEFAULT 'PROPOSED',
    "label" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "idempotencyKey" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "confirmedAt" TIMESTAMPTZ,
    "executedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIActionProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeHelpRequest" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "interactionId" UUID,
    "type" "HelpRequestType" NOT NULL DEFAULT 'GENERAL',
    "status" "HelpRequestStatus" NOT NULL DEFAULT 'OPEN',
    "subject" TEXT NOT NULL,
    "descriptionRedacted" TEXT NOT NULL,
    "assignedRole" TEXT NOT NULL DEFAULT 'HR_ADMIN',
    "resolvedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EmployeeHelpRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationTemplate" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'EMAIL',
    "subjectTemplate" TEXT NOT NULL,
    "bodyTemplate" TEXT NOT NULL,
    "state" "NotificationTemplateState" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMPTZ,
    "approvedByUserId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRule" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" "AutomationTrigger" NOT NULL,
    "action" "AutomationAction" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB NOT NULL,
    "notificationTemplateId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ruleId" UUID,
    "trigger" "AutomationTrigger" NOT NULL,
    "status" "AutomationRunStatus" NOT NULL DEFAULT 'RUNNING',
    "idempotencyKey" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "input" JSONB,
    "output" JSONB,
    "errorCode" TEXT,
    "scheduledAt" TIMESTAMPTZ NOT NULL,
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ruleId" UUID,
    "runId" UUID,
    "templateId" UUID NOT NULL,
    "employeeId" UUID,
    "taskId" UUID,
    "recipientUserId" UUID,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'EMAIL',
    "state" "NotificationState" NOT NULL DEFAULT 'PENDING',
    "dedupeKey" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ,
    "sentAt" TIMESTAMPTZ,
    "acknowledgedAt" TIMESTAMPTZ,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_clerkOrgId_key" ON "Tenant"("clerkOrgId");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_clerkUserId_key" ON "User"("clerkUserId");

-- CreateIndex
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_tenantId_userId_key" ON "Membership"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_tenantId_id_key" ON "Membership"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_tenantId_clerkOrgId_userId_key" ON "Membership"("tenantId", "clerkOrgId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_tenantId_key_key" ON "Role"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Role_tenantId_id_key" ON "Role"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_key_key" ON "Permission"("key");

-- CreateIndex
CREATE INDEX "MembershipRole_tenantId_roleId_idx" ON "MembershipRole"("tenantId", "roleId");

-- CreateIndex
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Department_tenantId_name_key" ON "Department"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Department_tenantId_id_key" ON "Department"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Location_tenantId_name_key" ON "Location"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Location_tenantId_id_key" ON "Location"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Employee_tenantId_startDate_idx" ON "Employee"("tenantId", "startDate");

-- CreateIndex
CREATE INDEX "Employee_tenantId_departmentId_status_idx" ON "Employee"("tenantId", "departmentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_tenantId_employeeNumber_key" ON "Employee"("tenantId", "employeeNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_tenantId_id_key" ON "Employee"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowTemplate_tenantId_name_key" ON "WorkflowTemplate"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowTemplate_tenantId_id_key" ON "WorkflowTemplate"("tenantId", "id");

-- CreateIndex
CREATE INDEX "TemplateVersion_tenantId_state_idx" ON "TemplateVersion"("tenantId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateVersion_tenantId_templateId_version_key" ON "TemplateVersion"("tenantId", "templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateVersion_tenantId_id_key" ON "TemplateVersion"("tenantId", "id");

-- CreateIndex
CREATE INDEX "TaskTemplate_tenantId_templateVersionId_sortOrder_idx" ON "TaskTemplate"("tenantId", "templateVersionId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "TaskTemplate_tenantId_templateVersionId_key_key" ON "TaskTemplate"("tenantId", "templateVersionId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "TaskTemplate_tenantId_id_key" ON "TaskTemplate"("tenantId", "id");

-- CreateIndex
CREATE INDEX "WorkflowInstance_tenantId_employeeId_state_idx" ON "WorkflowInstance"("tenantId", "employeeId", "state");

-- CreateIndex
CREATE INDEX "WorkflowInstance_tenantId_createdAt_idx" ON "WorkflowInstance"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowInstance_tenantId_id_key" ON "WorkflowInstance"("tenantId", "id");

-- CreateIndex
CREATE INDEX "TaskInstance_tenantId_state_dueDate_idx" ON "TaskInstance"("tenantId", "state", "dueDate");

-- CreateIndex
CREATE INDEX "TaskInstance_tenantId_ownerRole_state_idx" ON "TaskInstance"("tenantId", "ownerRole", "state");

-- CreateIndex
CREATE UNIQUE INDEX "TaskInstance_tenantId_workflowInstanceId_templateTaskKey_key" ON "TaskInstance"("tenantId", "workflowInstanceId", "templateTaskKey");

-- CreateIndex
CREATE UNIQUE INDEX "TaskInstance_tenantId_id_key" ON "TaskInstance"("tenantId", "id");

-- CreateIndex
CREATE INDEX "TaskDependency_tenantId_prerequisiteId_idx" ON "TaskDependency"("tenantId", "prerequisiteId");

-- CreateIndex
CREATE INDEX "TaskAssignment_tenantId_assigneeId_idx" ON "TaskAssignment"("tenantId", "assigneeId");

-- CreateIndex
CREATE INDEX "TaskAssignment_tenantId_roleKey_idx" ON "TaskAssignment"("tenantId", "roleKey");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_occurredAt_idx" ON "AuditEvent"("tenantId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_entityType_entityId_idx" ON "AuditEvent"("tenantId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_tenantId_expiresAt_idx" ON "IdempotencyRecord"("tenantId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_tenantId_operation_key_key" ON "IdempotencyRecord"("tenantId", "operation", "key");

-- CreateIndex
CREATE INDEX "EmployeePortalAccess_userId_status_idx" ON "EmployeePortalAccess"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePortalAccess_tenantId_employeeId_key" ON "EmployeePortalAccess"("tenantId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePortalAccess_tenantId_userId_key" ON "EmployeePortalAccess"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePortalAccess_tenantId_id_key" ON "EmployeePortalAccess"("tenantId", "id");

-- CreateIndex
CREATE INDEX "KnowledgeDocument_tenantId_employeeVisible_retiredAt_idx" ON "KnowledgeDocument"("tenantId", "employeeVisible", "retiredAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeDocument_tenantId_id_key" ON "KnowledgeDocument"("tenantId", "id");

-- CreateIndex
CREATE INDEX "KnowledgeDocumentVersion_tenantId_state_publishedAt_idx" ON "KnowledgeDocumentVersion"("tenantId", "state", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeDocumentVersion_tenantId_documentId_version_key" ON "KnowledgeDocumentVersion"("tenantId", "documentId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeDocumentVersion_tenantId_id_key" ON "KnowledgeDocumentVersion"("tenantId", "id");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_tenantId_versionId_idx" ON "KnowledgeChunk"("tenantId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeChunk_tenantId_versionId_ordinal_key" ON "KnowledgeChunk"("tenantId", "versionId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeChunk_tenantId_id_key" ON "KnowledgeChunk"("tenantId", "id");

-- CreateIndex
CREATE INDEX "AIConversation_tenantId_employeeId_updatedAt_idx" ON "AIConversation"("tenantId", "employeeId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "AIConversation_tenantId_expiresAt_idx" ON "AIConversation"("tenantId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIConversation_tenantId_id_key" ON "AIConversation"("tenantId", "id");

-- CreateIndex
CREATE INDEX "AIInteraction_tenantId_employeeId_createdAt_idx" ON "AIInteraction"("tenantId", "employeeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AIInteraction_tenantId_createdAt_idx" ON "AIInteraction"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIInteraction_tenantId_id_key" ON "AIInteraction"("tenantId", "id");

-- CreateIndex
CREATE INDEX "AIInteractionCitation_tenantId_chunkId_idx" ON "AIInteractionCitation"("tenantId", "chunkId");

-- CreateIndex
CREATE INDEX "AIActionProposal_tenantId_employeeId_status_idx" ON "AIActionProposal"("tenantId", "employeeId", "status");

-- CreateIndex
CREATE INDEX "AIActionProposal_tenantId_expiresAt_idx" ON "AIActionProposal"("tenantId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIActionProposal_tenantId_id_key" ON "AIActionProposal"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AIActionProposal_tenantId_idempotencyKey_key" ON "AIActionProposal"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "EmployeeHelpRequest_tenantId_assignedRole_status_idx" ON "EmployeeHelpRequest"("tenantId", "assignedRole", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeHelpRequest_tenantId_id_key" ON "EmployeeHelpRequest"("tenantId", "id");

-- CreateIndex
CREATE INDEX "NotificationTemplate_tenantId_state_idx" ON "NotificationTemplate"("tenantId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_tenantId_key_version_key" ON "NotificationTemplate"("tenantId", "key", "version");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_tenantId_id_key" ON "NotificationTemplate"("tenantId", "id");

-- CreateIndex
CREATE INDEX "AutomationRule_tenantId_enabled_trigger_idx" ON "AutomationRule"("tenantId", "enabled", "trigger");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRule_tenantId_name_key" ON "AutomationRule"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRule_tenantId_id_key" ON "AutomationRule"("tenantId", "id");

-- CreateIndex
CREATE INDEX "AutomationRun_tenantId_status_scheduledAt_idx" ON "AutomationRun"("tenantId", "status", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_tenantId_idempotencyKey_key" ON "AutomationRun"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_tenantId_id_key" ON "AutomationRun"("tenantId", "id");

-- CreateIndex
CREATE INDEX "NotificationDelivery_tenantId_state_nextAttemptAt_idx" ON "NotificationDelivery"("tenantId", "state", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_tenantId_employeeId_createdAt_idx" ON "NotificationDelivery"("tenantId", "employeeId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_tenantId_dedupeKey_key" ON "NotificationDelivery"("tenantId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_tenantId_id_key" ON "NotificationDelivery"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Role" ADD CONSTRAINT "Role_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_tenantId_membershipId_fkey" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "Membership"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_tenantId_roleId_fkey" FOREIGN KEY ("tenantId", "roleId") REFERENCES "Role"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_tenantId_departmentId_fkey" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "Department"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_tenantId_locationId_fkey" FOREIGN KEY ("tenantId", "locationId") REFERENCES "Location"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowTemplate" ADD CONSTRAINT "WorkflowTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_tenantId_templateId_fkey" FOREIGN KEY ("tenantId", "templateId") REFERENCES "WorkflowTemplate"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskTemplate" ADD CONSTRAINT "TaskTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskTemplate" ADD CONSTRAINT "TaskTemplate_tenantId_templateVersionId_fkey" FOREIGN KEY ("tenantId", "templateVersionId") REFERENCES "TemplateVersion"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowInstance" ADD CONSTRAINT "WorkflowInstance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowInstance" ADD CONSTRAINT "WorkflowInstance_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowInstance" ADD CONSTRAINT "WorkflowInstance_tenantId_templateVersionId_fkey" FOREIGN KEY ("tenantId", "templateVersionId") REFERENCES "TemplateVersion"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskInstance" ADD CONSTRAINT "TaskInstance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskInstance" ADD CONSTRAINT "TaskInstance_tenantId_workflowInstanceId_fkey" FOREIGN KEY ("tenantId", "workflowInstanceId") REFERENCES "WorkflowInstance"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskDependency" ADD CONSTRAINT "TaskDependency_tenantId_dependentId_fkey" FOREIGN KEY ("tenantId", "dependentId") REFERENCES "TaskInstance"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskDependency" ADD CONSTRAINT "TaskDependency_tenantId_prerequisiteId_fkey" FOREIGN KEY ("tenantId", "prerequisiteId") REFERENCES "TaskInstance"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskAssignment" ADD CONSTRAINT "TaskAssignment_tenantId_taskId_fkey" FOREIGN KEY ("tenantId", "taskId") REFERENCES "TaskInstance"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePortalAccess" ADD CONSTRAINT "EmployeePortalAccess_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePortalAccess" ADD CONSTRAINT "EmployeePortalAccess_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePortalAccess" ADD CONSTRAINT "EmployeePortalAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeDocument" ADD CONSTRAINT "KnowledgeDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeDocumentVersion" ADD CONSTRAINT "KnowledgeDocumentVersion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeDocumentVersion" ADD CONSTRAINT "KnowledgeDocumentVersion_tenantId_documentId_fkey" FOREIGN KEY ("tenantId", "documentId") REFERENCES "KnowledgeDocument"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeDocumentVersion" ADD CONSTRAINT "KnowledgeDocumentVersion_publishedByUserId_fkey" FOREIGN KEY ("publishedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_tenantId_versionId_fkey" FOREIGN KEY ("tenantId", "versionId") REFERENCES "KnowledgeDocumentVersion"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIConversation" ADD CONSTRAINT "AIConversation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIConversation" ADD CONSTRAINT "AIConversation_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIConversation" ADD CONSTRAINT "AIConversation_tenantId_portalAccessId_fkey" FOREIGN KEY ("tenantId", "portalAccessId") REFERENCES "EmployeePortalAccess"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteraction" ADD CONSTRAINT "AIInteraction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteraction" ADD CONSTRAINT "AIInteraction_tenantId_conversationId_fkey" FOREIGN KEY ("tenantId", "conversationId") REFERENCES "AIConversation"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteraction" ADD CONSTRAINT "AIInteraction_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteraction" ADD CONSTRAINT "AIInteraction_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteractionCitation" ADD CONSTRAINT "AIInteractionCitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteractionCitation" ADD CONSTRAINT "AIInteractionCitation_tenantId_interactionId_fkey" FOREIGN KEY ("tenantId", "interactionId") REFERENCES "AIInteraction"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInteractionCitation" ADD CONSTRAINT "AIInteractionCitation_tenantId_chunkId_fkey" FOREIGN KEY ("tenantId", "chunkId") REFERENCES "KnowledgeChunk"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIActionProposal" ADD CONSTRAINT "AIActionProposal_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIActionProposal" ADD CONSTRAINT "AIActionProposal_tenantId_interactionId_fkey" FOREIGN KEY ("tenantId", "interactionId") REFERENCES "AIInteraction"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIActionProposal" ADD CONSTRAINT "AIActionProposal_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeHelpRequest" ADD CONSTRAINT "EmployeeHelpRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeHelpRequest" ADD CONSTRAINT "EmployeeHelpRequest_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeHelpRequest" ADD CONSTRAINT "EmployeeHelpRequest_tenantId_interactionId_fkey" FOREIGN KEY ("tenantId", "interactionId") REFERENCES "AIInteraction"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationTemplate" ADD CONSTRAINT "NotificationTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationTemplate" ADD CONSTRAINT "NotificationTemplate_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_tenantId_notificationTemplateId_fkey" FOREIGN KEY ("tenantId", "notificationTemplateId") REFERENCES "NotificationTemplate"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_tenantId_ruleId_fkey" FOREIGN KEY ("tenantId", "ruleId") REFERENCES "AutomationRule"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_ruleId_fkey" FOREIGN KEY ("tenantId", "ruleId") REFERENCES "AutomationRule"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_runId_fkey" FOREIGN KEY ("tenantId", "runId") REFERENCES "AutomationRun"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_templateId_fkey" FOREIGN KEY ("tenantId", "templateId") REFERENCES "NotificationTemplate"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_tenantId_taskId_fkey" FOREIGN KEY ("tenantId", "taskId") REFERENCES "TaskInstance"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Tenant isolation is enforced in the database as defense in depth.
CREATE OR REPLACE FUNCTION app_current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit events are append-only';
END;
$$;

CREATE TRIGGER audit_event_immutable
BEFORE UPDATE OR DELETE ON "AuditEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'Membership','Role','Department','Location','Employee','WorkflowTemplate',
    'TemplateVersion','TaskTemplate','WorkflowInstance','TaskInstance',
    'TaskDependency','TaskAssignment','AuditEvent','IdempotencyRecord',
    'EmployeePortalAccess','KnowledgeDocument','KnowledgeDocumentVersion',
    'KnowledgeChunk','AIConversation','AIInteraction','AIInteractionCitation',
    'AIActionProposal','EmployeeHelpRequest','NotificationTemplate',
    'AutomationRule','AutomationRun','NotificationDelivery'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant_id()) WITH CHECK ("tenantId" = app_current_tenant_id())',
      table_name
    );
  END LOOP;
END $$;
