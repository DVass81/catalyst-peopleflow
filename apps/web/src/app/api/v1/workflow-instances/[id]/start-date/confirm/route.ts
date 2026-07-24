import { randomUUID } from "node:crypto";
import { confirmWorkflowStartDateChange } from "@/lib/workflow-date-service";
import { apiError, ok, requireIdempotencyKey } from "@/lib/http";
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
    return ok(
      await confirmWorkflowStartDateChange(
        principal,
        id,
        await request.json(),
        requireIdempotencyKey(request),
      ),
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
