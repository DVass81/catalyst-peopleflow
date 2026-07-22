import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { createEmployeeRecord, getWorkspace } from "@/lib/workspace-service";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "employees:read");
    const workspace = await getWorkspace(principal);
    return ok(workspace.employees);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "employees:write");
    return ok(await createEmployeeRecord(principal, await request.json()), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}

