import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { completeTaskRecord } from "@/lib/workspace-service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "tasks:complete");
    const { id } = await context.params;
    return ok(await completeTaskRecord(principal, id, await request.json()));
  } catch (error) {
    return apiError(error, requestId);
  }
}

