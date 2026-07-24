import { randomUUID } from "node:crypto";
import { inviteEmployeeToPortal } from "@/lib/employee-invitation-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "employees:write");
    const { id } = await context.params;
    return ok(await inviteEmployeeToPortal(principal, id), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
