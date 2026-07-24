import "server-only";
import { auth } from "@clerk/nextjs/server";
import { database, withTenant } from "@catalyst/database";

export interface Principal {
  tenantId: string;
  actorUserId: string;
  clerkUserId: string;
  permissions: Set<string>;
}

export interface EmployeePrincipal extends Principal {
  employeeId: string;
  portalAccessId: string;
}

export class AccessError extends Error {
  constructor(message: string, readonly status: 401 | 403 | 503) {
    super(message);
    this.name = "AccessError";
  }
}

export async function requirePrincipal(): Promise<Principal> {
  if (process.env.CATALYST_DEMO_MODE === "true") {
    if (process.env.NODE_ENV === "production") {
      throw new AccessError("Development identity is disabled in production", 503);
    }
    const tenantId = process.env.CATALYST_DEMO_TENANT_ID;
    const actorUserId = process.env.CATALYST_DEMO_USER_ID;
    if (!tenantId || !actorUserId) throw new AccessError("Development identity is incomplete", 503);
    return { tenantId, actorUserId, clerkUserId: "demo-user", permissions: new Set(["*"]) };
  }

  if (!process.env.CLERK_SECRET_KEY || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    throw new AccessError("Clerk is not configured", 503);
  }
  const session = await auth();
  if (!session.userId || !session.orgId) throw new AccessError("Sign in and select an organization", 401);
  const [tenant, user] = await Promise.all([
    database.tenant.findUnique({ where: { clerkOrgId: session.orgId }, select: { id: true } }),
    database.user.findUnique({ where: { clerkUserId: session.userId }, select: { id: true } }),
  ]);
  if (!tenant || !user) throw new AccessError("Your organization membership is not provisioned", 403);
  const membership = await withTenant(tenant.id, (transaction) =>
    transaction.membership.findUnique({
      where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    }),
  );
  if (!membership) throw new AccessError("Organization membership was not found", 403);
  const permissions = new Set(
    membership.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.key)),
  );
  return { tenantId: tenant.id, actorUserId: user.id, clerkUserId: session.userId, permissions };
}

export function requirePermission(principal: Principal, permission: string): void {
  if (!principal.permissions.has("*") && !principal.permissions.has(permission)) {
    throw new AccessError("You do not have permission to perform this action", 403);
  }
}

export async function requireEmployeePrincipal(): Promise<EmployeePrincipal> {
  const principal = await requirePrincipal();
  const access = await withTenant(principal.tenantId, (transaction) =>
    transaction.employeePortalAccess.findFirst({
      where: {
        tenantId: principal.tenantId,
        userId: principal.actorUserId,
        status: "ACTIVE",
        employee: { deletedAt: null },
      },
      select: { id: true, employeeId: true },
    }),
  );
  if (!access) {
    throw new AccessError("Your employee portal access is not active", 403);
  }
  return { ...principal, employeeId: access.employeeId, portalAccessId: access.id };
}
