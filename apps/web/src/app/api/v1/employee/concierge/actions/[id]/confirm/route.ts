import { randomUUID } from "node:crypto";
import { confirmAIAction } from "@/lib/employee-service";
import { apiError, ok, requireIdempotencyKey } from "@/lib/http";
import { requireEmployeePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requireEmployeePrincipal();
    const { id } = await context.params;
    return ok(await confirmAIAction(principal, id, requireIdempotencyKey(request)));
  } catch (error) {
    return apiError(error, requestId);
  }
}
