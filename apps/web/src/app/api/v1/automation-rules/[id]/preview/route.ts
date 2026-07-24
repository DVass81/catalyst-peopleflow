import { randomUUID } from "node:crypto";
import { previewAutomationRule } from "@/lib/automation-service";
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
    requirePermission(principal, "automation:manage");
    const { id } = await context.params;
    return ok(await previewAutomationRule(principal, id));
  } catch (error) {
    return apiError(error, requestId);
  }
}
