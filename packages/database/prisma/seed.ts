import { createHash } from "node:crypto";
import { PrismaClient, TaskState, TemplateState } from "@prisma/client";

const prisma = new PrismaClient();
const TENANT_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000101";
const HR_DEPARTMENT_ID = "00000000-0000-4000-8000-000000000201";
const OPERATIONS_DEPARTMENT_ID = "00000000-0000-4000-8000-000000000202";
const LOCATION_ID = "00000000-0000-4000-8000-000000000301";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000401";
const VERSION_ID = "00000000-0000-4000-8000-000000000402";
const EMPLOYEE_ID = "00000000-0000-4000-8000-000000000501";
const MEMBERSHIP_ID = "00000000-0000-4000-8000-000000000601";
const HR_ROLE_ID = "00000000-0000-4000-8000-000000000602";
const PORTAL_ACCESS_ID = "00000000-0000-4000-8000-000000000603";
const KNOWLEDGE_DOCUMENT_ID = "00000000-0000-4000-8000-000000000701";
const KNOWLEDGE_VERSION_ID = "00000000-0000-4000-8000-000000000702";
const REMINDER_TEMPLATE_ID = "00000000-0000-4000-8000-000000000801";
const REMINDER_RULE_ID = "00000000-0000-4000-8000-000000000802";
const BLOCKER_TEMPLATE_ID = "00000000-0000-4000-8000-000000000803";
const BLOCKER_RULE_ID = "00000000-0000-4000-8000-000000000804";
const RECRUITING_CONNECTION_ID = "00000000-0000-4000-8000-000000000901";
const REQUISITION_ID = "00000000-0000-4000-8000-000000000902";
const CERTIFICATION_CRITERION_ID = "00000000-0000-4000-8000-000000000903";
const EXPERIENCE_CRITERION_ID = "00000000-0000-4000-8000-000000000904";
const BLUEPRINT_CRITERION_ID = "00000000-0000-4000-8000-000000000905";

async function seed(): Promise<void> {
  await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${TENANT_ID}, true)`;
  await tx.tenant.upsert({
    where: { id: TENANT_ID },
    update: {
      conciergeEnabled: true,
      safeActionsEnabled: true,
      operationsAutopilotEnabled: true,
      recruitingIntelligenceEnabled: true,
      recruitingSafeActionsEnabled: true,
    },
    create: {
      id: TENANT_ID,
      name: "Northstar Fabrication Group",
      slug: "northstar-fabrication",
      conciergeEnabled: true,
      safeActionsEnabled: true,
      operationsAutopilotEnabled: true,
      recruitingIntelligenceEnabled: true,
      recruitingSafeActionsEnabled: true,
    },
  });
  await tx.user.upsert({
    where: { id: USER_ID },
    update: {},
    create: { id: USER_ID, clerkUserId: "demo-user", email: "jordan@example.invalid", displayName: "Jordan Kim" },
  });
  await tx.membership.upsert({
    where: { tenantId_userId: { tenantId: TENANT_ID, userId: USER_ID } },
    update: {},
    create: {
      id: MEMBERSHIP_ID,
      tenantId: TENANT_ID,
      userId: USER_ID,
      clerkOrgId: "demo-organization",
    },
  });
  await tx.role.upsert({
    where: { tenantId_key: { tenantId: TENANT_ID, key: "HR_ADMIN" } },
    update: {},
    create: {
      id: HR_ROLE_ID,
      tenantId: TENANT_ID,
      key: "HR_ADMIN",
      name: "HR Administrator",
      system: true,
    },
  });
  const permissionKeys = [
    "workspace:read",
    "employees:read",
    "employees:write",
    "workflows:launch",
    "workflows:reschedule",
    "templates:read",
    "tasks:complete",
    "audit:read",
    "knowledge:manage",
    "knowledge:publish",
    "automation:manage",
    "automation:approve",
    "recruiting:read",
    "recruiting:manage",
    "recruiting:analyze",
    "recruiting:review",
    "recruiting:approve",
    "recruiting:integrations",
  ];
  for (const key of permissionKeys) {
    await tx.permission.upsert({
      where: { key },
      update: {},
      create: { key },
    });
  }
  const permissions = await tx.permission.findMany({
    where: { key: { in: permissionKeys } },
    select: { id: true },
  });
  await tx.rolePermission.createMany({
    data: permissions.map(({ id }) => ({ roleId: HR_ROLE_ID, permissionId: id })),
    skipDuplicates: true,
  });
  await tx.membershipRole.createMany({
    data: [{ tenantId: TENANT_ID, membershipId: MEMBERSHIP_ID, roleId: HR_ROLE_ID }],
    skipDuplicates: true,
  });
  await tx.department.createMany({
    data: [
      { id: HR_DEPARTMENT_ID, tenantId: TENANT_ID, name: "Human Resources" },
      { id: OPERATIONS_DEPARTMENT_ID, tenantId: TENANT_ID, name: "Operations" },
    ],
    skipDuplicates: true,
  });
  await tx.location.upsert({
    where: { tenantId_name: { tenantId: TENANT_ID, name: "Plant A — Cleveland" } },
    update: {},
    create: { id: LOCATION_ID, tenantId: TENANT_ID, name: "Plant A — Cleveland", timezone: "America/New_York" },
  });
  await tx.workflowTemplate.upsert({
    where: { id: TEMPLATE_ID },
    update: {},
    create: { id: TEMPLATE_ID, tenantId: TENANT_ID, name: "Production Welder Onboarding", description: "Day One-ready welder onboarding" },
  });
  await tx.templateVersion.upsert({
    where: { id: VERSION_ID },
    update: {},
    create: { id: VERSION_ID, tenantId: TENANT_ID, templateId: TEMPLATE_ID, version: 1, state: TemplateState.PUBLISHED, publishedAt: new Date() },
  });
  await tx.taskTemplate.createMany({
    data: [
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "confirm-offer", title: "Confirm signed offer", stage: "Preboarding", ownerRole: "HR_ADMIN", dueOffsetDays: -7, required: true, blocking: true, sortOrder: 10, dependencyKeys: [] },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "verify-certification", title: "Verify welding certifications", stage: "Compliance", ownerRole: "SAFETY_ADMIN", dueOffsetDays: -3, required: true, blocking: true, sortOrder: 20, dependencyKeys: ["confirm-offer"], condition: { field: "department", operator: "EQUALS", value: "Operations" } },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "prepare-ppe", title: "Prepare PPE kit", stage: "Equipment", ownerRole: "SAFETY_ADMIN", dueOffsetDays: -2, required: true, blocking: true, sortOrder: 30, dependencyKeys: ["verify-certification"] },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "plant-orientation", title: "Complete plant safety orientation", stage: "First day", ownerRole: "SAFETY_ADMIN", dueOffsetDays: 0, required: true, blocking: true, sortOrder: 40, dependencyKeys: ["prepare-ppe"] }
      ,
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "review-day-one-plan", title: "Review your Day One arrival plan", stage: "Employee preparation", ownerRole: "EMPLOYEE", dueOffsetDays: -1, required: true, blocking: false, employeeVisible: true, sortOrder: 50, dependencyKeys: [] }
    ],
    skipDuplicates: true,
  });
  const employee = await tx.employee.upsert({
    where: { id: EMPLOYEE_ID },
    update: {},
    create: {
      id: EMPLOYEE_ID, tenantId: TENANT_ID,
      firstName: "Ava", lastName: "Martinez", position: "Production Welder II",
      personalEmail: "ava@example.invalid",
      departmentId: OPERATIONS_DEPARTMENT_ID, locationId: LOCATION_ID,
      managerName: "Marcus Lee", startDate: new Date("2026-07-27T00:00:00.000Z"),
      employmentType: "Full-time", workArrangement: "On-site"
    },
  });
  const existing = await tx.workflowInstance.findFirst({ where: { tenantId: TENANT_ID, employeeId: employee.id } });
  if (!existing) {
    await tx.workflowInstance.create({
      data: {
        tenantId: TENANT_ID, employeeId: employee.id, templateVersionId: VERSION_ID,
        startDateAnchor: employee.startDate,
        tasks: {
          create: [
            {
              templateTaskKey: "confirm-offer",
              title: "Confirm signed offer",
              stage: "Preboarding",
              ownerRole: "HR_ADMIN",
              dueDate: new Date("2026-07-20"),
              required: true,
              blocking: true,
              state: TaskState.COMPLETED,
              completedAt: new Date(),
            },
            {
              templateTaskKey: "verify-certification",
              title: "Verify welding certifications",
              stage: "Compliance",
              ownerRole: "SAFETY_ADMIN",
              dueDate: new Date("2026-07-24"),
              required: true,
              blocking: true,
              state: TaskState.READY,
            },
            {
              templateTaskKey: "review-day-one-plan",
              title: "Review your Day One arrival plan",
              stage: "Employee preparation",
              ownerRole: "EMPLOYEE",
              dueDate: new Date("2026-07-26"),
              required: true,
              blocking: false,
              employeeVisible: true,
              state: TaskState.READY,
            },
          ],
        },
      },
    });
  } else {
    await tx.taskInstance.upsert({
      where: {
        tenantId_workflowInstanceId_templateTaskKey: {
          tenantId: TENANT_ID,
          workflowInstanceId: existing.id,
          templateTaskKey: "review-day-one-plan",
        },
      },
      update: { employeeVisible: true },
      create: {
        tenantId: TENANT_ID,
        workflowInstanceId: existing.id,
        templateTaskKey: "review-day-one-plan",
        title: "Review your Day One arrival plan",
        stage: "Employee preparation",
        ownerRole: "EMPLOYEE",
        dueDate: new Date("2026-07-26"),
        required: true,
        blocking: false,
        employeeVisible: true,
        state: TaskState.READY,
      },
    });
  }
  await tx.employeePortalAccess.upsert({
    where: { tenantId_employeeId: { tenantId: TENANT_ID, employeeId: employee.id } },
    update: { status: "ACTIVE", activatedAt: new Date() },
    create: {
      id: PORTAL_ACCESS_ID,
      tenantId: TENANT_ID,
      employeeId: employee.id,
      userId: USER_ID,
      status: "ACTIVE",
      activatedAt: new Date(),
    },
  });
  await tx.knowledgeDocument.upsert({
    where: { id: KNOWLEDGE_DOCUMENT_ID },
    update: { employeeVisible: true },
    create: {
      id: KNOWLEDGE_DOCUMENT_ID,
      tenantId: TENANT_ID,
      title: "Northstar Day One and PPE Policy",
      description: "Synthetic employee-facing policy for the development tenant.",
      employeeVisible: true,
      audienceDepartmentIds: [OPERATIONS_DEPARTMENT_ID],
      audienceLocationIds: [LOCATION_ID],
      audienceRoleKeys: ["EMPLOYEE"],
    },
  });
  await tx.knowledgeDocumentVersion.upsert({
    where: { id: KNOWLEDGE_VERSION_ID },
    update: { state: "PUBLISHED", scanState: "CLEAN" },
    create: {
      id: KNOWLEDGE_VERSION_ID,
      tenantId: TENANT_ID,
      documentId: KNOWLEDGE_DOCUMENT_ID,
      version: 1,
      state: "PUBLISHED",
      sourceFileName: "synthetic-day-one-policy.txt",
      mimeType: "text/plain",
      storageKey: `${TENANT_ID}/knowledge/synthetic-day-one-policy.txt`,
      checksumSha256: "synthetic-fixture-not-a-real-file",
      byteSize: 412,
      scanState: "CLEAN",
      scanProvider: "synthetic-seed",
      publishedAt: new Date(),
      publishedByUserId: USER_ID,
    },
  });
  await tx.knowledgeChunk.createMany({
    data: [
      {
        tenantId: TENANT_ID,
        versionId: KNOWLEDGE_VERSION_ID,
        ordinal: 0,
        heading: "Day One arrival",
        content: "New production employees should arrive at the Plant A visitor entrance by 7:30 AM. Bring only the identity and work-authorization documents listed in the secure employee portal. Do not email copies of identity documents.",
        tokenCount: 39,
      },
      {
        tenantId: TENANT_ID,
        versionId: KNOWLEDGE_VERSION_ID,
        ordinal: 1,
        heading: "Personal protective equipment",
        content: "Northstar provides required safety glasses, hearing protection, gloves, and role-specific protective equipment during Day One orientation. Employees should wear closed-toe work shoes and follow the safety trainer’s posted instructions.",
        tokenCount: 36,
      },
    ],
    skipDuplicates: true,
  });
  await tx.notificationTemplate.upsert({
    where: { id: REMINDER_TEMPLATE_ID },
    update: { state: "APPROVED" },
    create: {
      id: REMINDER_TEMPLATE_ID,
      tenantId: TENANT_ID,
      key: "employee-task-reminder",
      version: 1,
      name: "Employee task reminder",
      subjectTemplate: "Action due: {{taskTitle}}",
      bodyTemplate: "Hello {{employeeName}}, your onboarding task “{{taskTitle}}” is due {{dueDate}}. Open your secure PeopleFlow portal: {{portalUrl}}",
      state: "APPROVED",
      approvedAt: new Date(),
      approvedByUserId: USER_ID,
    },
  });
  await tx.notificationTemplate.upsert({
    where: { id: BLOCKER_TEMPLATE_ID },
    update: { state: "APPROVED" },
    create: {
      id: BLOCKER_TEMPLATE_ID,
      tenantId: TENANT_ID,
      key: "day-one-blocker",
      version: 1,
      name: "Day One blocker escalation",
      subjectTemplate: "Day One blocker: {{taskTitle}}",
      bodyTemplate: "{{employeeName}} has an incomplete Day One blocker, “{{taskTitle}}”, before {{startDate}}. Review it in PeopleFlow: {{portalUrl}}",
      state: "APPROVED",
      approvedAt: new Date(),
      approvedByUserId: USER_ID,
    },
  });
  await tx.automationRule.upsert({
    where: { id: REMINDER_RULE_ID },
    update: { enabled: true },
    create: {
      id: REMINDER_RULE_ID,
      tenantId: TENANT_ID,
      name: "Employee task reminder",
      trigger: "TASK_DUE",
      action: "SEND_REMINDER",
      enabled: true,
      config: { daysBefore: 1, includeOverdue: true },
      notificationTemplateId: REMINDER_TEMPLATE_ID,
    },
  });
  await tx.automationRule.upsert({
    where: { id: BLOCKER_RULE_ID },
    update: { enabled: true },
    create: {
      id: BLOCKER_RULE_ID,
      tenantId: TENANT_ID,
      name: "Day One blocker escalation",
      trigger: "BLOCKER_RISK",
      action: "ESCALATE",
      enabled: true,
      config: { withinDaysOfStart: 2 },
      notificationTemplateId: BLOCKER_TEMPLATE_ID,
    },
  });

  await tx.recruitingConnection.upsert({
    where: { id: RECRUITING_CONNECTION_ID },
    update: { state: "ACTIVE" },
    create: {
      id: RECRUITING_CONNECTION_ID,
      tenantId: TENANT_ID,
      provider: "CSV",
      name: "Synthetic CSV intake",
      state: "ACTIVE",
      config: { mode: "CSV", partnerApproved: false, syntheticOnly: true },
      lastHealthyAt: new Date(),
    },
  });
  await tx.jobRequisition.upsert({
    where: { id: REQUISITION_ID },
    update: {},
    create: {
      id: REQUISITION_ID,
      tenantId: TENANT_ID,
      externalId: "synthetic-welder-2026",
      sourceProvider: "CSV",
      title: "Production Welder",
      departmentName: "Operations",
      locationName: "Plant A — Cleveland",
      employmentType: "Full-time",
      state: "OPEN",
      description: "Produce safe, specification-compliant structural welds while following approved quality and safety procedures.",
    },
  });
  await tx.qualificationCriterion.createMany({
    data: [
      {
        id: CERTIFICATION_CRITERION_ID,
        tenantId: TENANT_ID,
        requisitionId: REQUISITION_ID,
        key: "welding-certification",
        label: "Welding certification",
        description: "Current job-related AWS welding certification",
        importance: "REQUIRED",
        sortOrder: 1,
      },
      {
        id: EXPERIENCE_CRITERION_ID,
        tenantId: TENANT_ID,
        requisitionId: REQUISITION_ID,
        key: "mig-tig-experience",
        label: "MIG or TIG experience",
        description: "Documented production experience using MIG or TIG processes",
        importance: "REQUIRED",
        sortOrder: 2,
      },
      {
        id: BLUEPRINT_CRITERION_ID,
        tenantId: TENANT_ID,
        requisitionId: REQUISITION_ID,
        key: "blueprint-reading",
        label: "Blueprint reading",
        description: "Experience interpreting fabrication drawings and weld symbols",
        importance: "PREFERRED",
        sortOrder: 3,
      },
    ],
    skipDuplicates: true,
  });

  const recruitingFixtures = [
    {
      key: "ava",
      candidateId: "00000000-0000-4000-8000-000000000911",
      applicationId: "00000000-0000-4000-8000-000000000921",
      documentId: "00000000-0000-4000-8000-000000000931",
      name: "Ava Martinez",
      stage: "REVIEW" as const,
      resume: "PROFESSIONAL SUMMARY\nProduction welder with seven years of structural fabrication experience.\n\nCERTIFICATIONS\nAWS D1.1 certified welder. OSHA 10-hour General Industry.\n\nEXPERIENCE\nPerformed MIG and TIG welding from blueprints and maintained documented first-pass quality above 97%.",
    },
    {
      key: "noah",
      candidateId: "00000000-0000-4000-8000-000000000912",
      applicationId: "00000000-0000-4000-8000-000000000922",
      documentId: "00000000-0000-4000-8000-000000000932",
      name: "Noah Williams",
      stage: "REVIEW" as const,
      resume: "EXPERIENCE\nThree years in warehouse operations and one year assisting a fabrication team.\n\nSKILLS\nHand tools, material handling, safety inspections. Interested in completing formal welding certification.",
    },
    {
      key: "maya",
      candidateId: "00000000-0000-4000-8000-000000000913",
      applicationId: "00000000-0000-4000-8000-000000000923",
      documentId: "00000000-0000-4000-8000-000000000933",
      name: "Maya Chen",
      stage: "HIRED" as const,
      resume: "CERTIFICATIONS\nCurrent AWS Certified Welding Inspector credential and OSHA 30.\n\nEXPERIENCE\nEight years of MIG, TIG, and structural welding. Led daily quality checks and mentored four apprentices.",
    },
  ];
  for (const fixture of recruitingFixtures) {
    await tx.candidate.upsert({
      where: { id: fixture.candidateId },
      update: {},
      create: {
        id: fixture.candidateId,
        tenantId: TENANT_ID,
        sourceProvider: "CSV",
        externalCandidateId: `synthetic-candidate-${fixture.key}`,
        displayName: fixture.name,
        retentionExpiresAt: new Date("2027-07-23T00:00:00.000Z"),
        consentRecordedAt: new Date(),
      },
    });
    await tx.application.upsert({
      where: { id: fixture.applicationId },
      update: { stage: fixture.stage },
      create: {
        id: fixture.applicationId,
        tenantId: TENANT_ID,
        connectionId: RECRUITING_CONNECTION_ID,
        requisitionId: REQUISITION_ID,
        candidateId: fixture.candidateId,
        externalApplicationId: `synthetic-application-${fixture.key}`,
        sourceProvider: "CSV",
        sourceLabel: "Synthetic CSV",
        stage: fixture.stage,
        appliedAt: new Date("2026-07-21T14:00:00.000Z"),
      },
    });
    const checksum = createHash("sha256").update(fixture.resume).digest("hex");
    const document = await tx.candidateDocument.findUnique({
      where: { tenantId_checksumSha256: { tenantId: TENANT_ID, checksumSha256: checksum } },
    });
    if (!document) {
      await tx.candidateDocument.create({
        data: {
          id: fixture.documentId,
          tenantId: TENANT_ID,
          candidateId: fixture.candidateId,
          applicationId: fixture.applicationId,
          type: "RESUME",
          state: "READY",
          sourceFileName: `${fixture.key}-resume.txt`,
          mimeType: "text/plain",
          storageKey: `synthetic://${fixture.documentId}`,
          checksumSha256: checksum,
          byteSize: Buffer.byteLength(fixture.resume, "utf8"),
          segments: {
            create: fixture.resume.split(/\n\n/).map((content, ordinal) => ({
              ordinal,
              content,
            })),
          },
        },
      });
    }
  }
  }, { timeout: 30_000 });
}

seed().finally(async () => prisma.$disconnect());
