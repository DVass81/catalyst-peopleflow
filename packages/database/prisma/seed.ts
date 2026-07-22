import { PrismaClient, TaskState, TemplateState } from "@prisma/client";

const prisma = new PrismaClient();
const TENANT_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000101";
const HR_DEPARTMENT_ID = "00000000-0000-4000-8000-000000000201";
const OPERATIONS_DEPARTMENT_ID = "00000000-0000-4000-8000-000000000202";
const LOCATION_ID = "00000000-0000-4000-8000-000000000301";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000401";
const VERSION_ID = "00000000-0000-4000-8000-000000000402";

async function seed(): Promise<void> {
  await prisma.tenant.upsert({
    where: { id: TENANT_ID },
    update: {},
    create: { id: TENANT_ID, name: "Northstar Fabrication Group", slug: "northstar-fabrication" },
  });
  await prisma.user.upsert({
    where: { id: USER_ID },
    update: {},
    create: { id: USER_ID, clerkUserId: "demo-user", email: "jordan@example.invalid", displayName: "Jordan Kim" },
  });
  await prisma.department.createMany({
    data: [
      { id: HR_DEPARTMENT_ID, tenantId: TENANT_ID, name: "Human Resources" },
      { id: OPERATIONS_DEPARTMENT_ID, tenantId: TENANT_ID, name: "Operations" },
    ],
    skipDuplicates: true,
  });
  await prisma.location.upsert({
    where: { tenantId_name: { tenantId: TENANT_ID, name: "Plant A — Cleveland" } },
    update: {},
    create: { id: LOCATION_ID, tenantId: TENANT_ID, name: "Plant A — Cleveland", timezone: "America/New_York" },
  });
  await prisma.workflowTemplate.upsert({
    where: { id: TEMPLATE_ID },
    update: {},
    create: { id: TEMPLATE_ID, tenantId: TENANT_ID, name: "Production Welder Onboarding", description: "Day One-ready welder onboarding" },
  });
  await prisma.templateVersion.upsert({
    where: { id: VERSION_ID },
    update: {},
    create: { id: VERSION_ID, tenantId: TENANT_ID, templateId: TEMPLATE_ID, version: 1, state: TemplateState.PUBLISHED, publishedAt: new Date() },
  });
  await prisma.taskTemplate.createMany({
    data: [
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "confirm-offer", title: "Confirm signed offer", stage: "Preboarding", ownerRole: "HR_ADMIN", dueOffsetDays: -7, required: true, blocking: true, sortOrder: 10, dependencyKeys: [] },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "verify-certification", title: "Verify welding certifications", stage: "Compliance", ownerRole: "SAFETY_ADMIN", dueOffsetDays: -3, required: true, blocking: true, sortOrder: 20, dependencyKeys: ["confirm-offer"], condition: { field: "department", operator: "EQUALS", value: "Operations" } },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "prepare-ppe", title: "Prepare PPE kit", stage: "Equipment", ownerRole: "SAFETY_ADMIN", dueOffsetDays: -2, required: true, blocking: true, sortOrder: 30, dependencyKeys: ["verify-certification"] },
      { tenantId: TENANT_ID, templateVersionId: VERSION_ID, key: "plant-orientation", title: "Complete plant safety orientation", stage: "First day", ownerRole: "SAFETY_ADMIN", dueOffsetDays: 0, required: true, blocking: true, sortOrder: 40, dependencyKeys: ["prepare-ppe"] }
    ],
    skipDuplicates: true,
  });
  const employee = await prisma.employee.upsert({
    where: { id: "00000000-0000-4000-8000-000000000501" },
    update: {},
    create: {
      id: "00000000-0000-4000-8000-000000000501", tenantId: TENANT_ID,
      firstName: "Ava", lastName: "Martinez", position: "Production Welder II",
      departmentId: OPERATIONS_DEPARTMENT_ID, locationId: LOCATION_ID,
      managerName: "Marcus Lee", startDate: new Date("2026-07-27T00:00:00.000Z"),
      employmentType: "Full-time", workArrangement: "On-site"
    },
  });
  const existing = await prisma.workflowInstance.findFirst({ where: { tenantId: TENANT_ID, employeeId: employee.id } });
  if (!existing) {
    await prisma.workflowInstance.create({
      data: {
        tenantId: TENANT_ID, employeeId: employee.id, templateVersionId: VERSION_ID,
        startDateAnchor: employee.startDate,
        tasks: {
          create: [
            { tenantId: TENANT_ID, templateTaskKey: "confirm-offer", title: "Confirm signed offer", stage: "Preboarding", ownerRole: "HR_ADMIN", dueDate: new Date("2026-07-20"), required: true, blocking: true, state: TaskState.COMPLETED, completedAt: new Date() },
            { tenantId: TENANT_ID, templateTaskKey: "verify-certification", title: "Verify welding certifications", stage: "Compliance", ownerRole: "SAFETY_ADMIN", dueDate: new Date("2026-07-24"), required: true, blocking: true, state: TaskState.READY }
          ]
        }
      }
    });
  }
}

seed().finally(async () => prisma.$disconnect());

