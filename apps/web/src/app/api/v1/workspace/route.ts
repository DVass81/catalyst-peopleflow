import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { getWorkspace } from "@/lib/workspace-service";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "workspace:read");
    return ok(await getWorkspace(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}

