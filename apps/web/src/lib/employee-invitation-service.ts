import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { database, withTenant } from "@catalyst/database";
import { AppError } from "./errors";
import type { Principal } from "./principal";

export async function inviteEmployeeToPortal(
  principal: Principal,
  employeeId: string,
) {
  const target = await withTenant(principal.tenantId, async (transaction) => {
    const [tenant, employee, existing] = await Promise.all([
      transaction.tenant.findUniqueOrThrow({
        where: { id: principal.tenantId },
        select: { clerkOrgId: true },
      }),
      transaction.employee.findFirst({
        where: { id: employeeId, tenantId: principal.tenantId, deletedAt: null },
        select: { id: true, personalEmail: true, firstName: true, lastName: true },
      }),
      transaction.employeePortalAccess.findFirst({
        where: { tenantId: principal.tenantId, employeeId },
      }),
    ]);
    if (!employee) throw new AppError("EMPLOYEE_NOT_FOUND", "The employee was not found.", 404);
    if (!employee.personalEmail) {
      throw new AppError(
        "EMPLOYEE_EMAIL_REQUIRED",
        "Add the employee’s invitation email before inviting them.",
        422,
      );
    }
    if (existing?.status === "ACTIVE") {
      return { tenant, employee, existing, alreadyActive: true };
    }
    return { tenant, employee, existing, alreadyActive: false };
  });
  if (target.alreadyActive) {
    return { id: target.existing!.id, status: "ACTIVE", replayed: true };
  }

  if (process.env.CATALYST_DEMO_MODE === "true") {
    return withTenant(principal.tenantId, async (transaction) => {
      const access = await transaction.employeePortalAccess.upsert({
        where: {
          tenantId_employeeId: {
            tenantId: principal.tenantId,
            employeeId: target.employee.id,
          },
        },
        update: {
          userId: principal.actorUserId,
          status: "ACTIVE",
          activatedAt: new Date(),
          revokedAt: null,
        },
        create: {
          tenantId: principal.tenantId,
          employeeId: target.employee.id,
          userId: principal.actorUserId,
          status: "ACTIVE",
          activatedAt: new Date(),
        },
      });
      await transaction.auditEvent.create({
        data: {
          tenantId: principal.tenantId,
          actorUserId: principal.actorUserId,
          eventType: "employee.portal_access.activated",
          entityType: "EmployeePortalAccess",
          entityId: access.id,
          source: "SYSTEM",
          metadata: { developmentOnly: true },
        },
      });
      return { id: access.id, status: access.status, replayed: false };
    });
  }

  if (!target.tenant.clerkOrgId) {
    throw new AppError(
      "CLERK_ORGANIZATION_NOT_CONFIGURED",
      "The tenant is not connected to a Clerk organization.",
      503,
    );
  }
  if (target.existing?.clerkInvitationId) {
    return { id: target.existing.id, status: target.existing.status, replayed: true };
  }
  const emailAddress = target.employee.personalEmail;
  if (!emailAddress) {
    throw new AppError(
      "EMPLOYEE_EMAIL_REQUIRED",
      "Add the employee’s invitation email before inviting them.",
      422,
    );
  }
  const client = await clerkClient();
  const invitation = await client.organizations.createOrganizationInvitation({
    organizationId: target.tenant.clerkOrgId,
    inviterUserId: principal.clerkUserId,
    emailAddress,
    role: "org:member",
    expiresInDays: 14,
    redirectUrl: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/employee`,
    publicMetadata: {
      catalystTenantId: principal.tenantId,
      catalystEmployeeId: target.employee.id,
      catalystAccess: "employee-portal",
    },
  });
  return withTenant(principal.tenantId, async (transaction) => {
    const access = await transaction.employeePortalAccess.upsert({
      where: {
        tenantId_employeeId: {
          tenantId: principal.tenantId,
          employeeId: target.employee.id,
        },
      },
      update: {
        status: "INVITED",
        clerkInvitationId: invitation.id,
        invitedAt: new Date(),
        revokedAt: null,
      },
      create: {
        tenantId: principal.tenantId,
        employeeId: target.employee.id,
        status: "INVITED",
        clerkInvitationId: invitation.id,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "employee.portal_invitation.sent",
        entityType: "EmployeePortalAccess",
        entityId: access.id,
        source: "INTEGRATION",
        metadata: {
          invitationId: invitation.id,
          expiresInDays: 14,
        },
      },
    });
    return { id: access.id, status: access.status, replayed: false };
  });
}

export async function activateAcceptedEmployeeInvitation(input: {
  invitationId: string;
  clerkOrganizationId: string;
  clerkUserId: string;
  email: string;
  tenantId: string;
  employeeId: string;
}) {
  const tenant = await database.tenant.findUnique({
    where: { clerkOrgId: input.clerkOrganizationId },
    select: { id: true },
  });
  if (!tenant || tenant.id !== input.tenantId) {
    throw new AppError(
      "INVITATION_TENANT_MISMATCH",
      "The invitation tenant does not match the Clerk organization.",
      422,
    );
  }
  const user = await database.user.upsert({
    where: { clerkUserId: input.clerkUserId },
    update: { email: input.email },
    create: {
      clerkUserId: input.clerkUserId,
      email: input.email,
      displayName: input.email.split("@")[0] || "Employee",
    },
  });
  return withTenant(tenant.id, async (transaction) => {
    const access = await transaction.employeePortalAccess.findFirst({
      where: {
        tenantId: tenant.id,
        employeeId: input.employeeId,
        clerkInvitationId: input.invitationId,
        status: "INVITED",
      },
    });
    if (!access) {
      throw new AppError(
        "PORTAL_INVITATION_NOT_FOUND",
        "No pending employee portal invitation matches this event.",
        404,
      );
    }
    await transaction.membership.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
      update: { clerkOrgId: input.clerkOrganizationId },
      create: {
        tenantId: tenant.id,
        userId: user.id,
        clerkOrgId: input.clerkOrganizationId,
      },
    });
    const activated = await transaction.employeePortalAccess.update({
      where: { id: access.id },
      data: {
        userId: user.id,
        status: "ACTIVE",
        activatedAt: new Date(),
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: tenant.id,
        eventType: "employee.portal_access.activated",
        entityType: "EmployeePortalAccess",
        entityId: access.id,
        source: "INTEGRATION",
        metadata: { invitationId: input.invitationId },
      },
    });
    return { id: activated.id, status: activated.status };
  });
}
