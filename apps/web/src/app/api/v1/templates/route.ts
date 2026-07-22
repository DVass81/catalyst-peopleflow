import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { getWorkspace } from "@/lib/workspace-service";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "templates:read");
    return ok((await getWorkspace(principal)).templates);
  } catch (error) {
    return apiError(error, requestId);
  }
}

