import { randomUUID } from "node:crypto";
import { previewWorkflowStartDateChange } from "@/lib/workflow-date-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "workflows:reschedule");
    const { id } = await context.params;
    return ok(await previewWorkflowStartDateChange(principal, id, await request.json()));
  } catch (error) {
    return apiError(error, requestId);
  }
}
