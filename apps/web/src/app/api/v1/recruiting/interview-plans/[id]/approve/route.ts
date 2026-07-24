import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { approveInterviewPlan } from "@/lib/recruiting-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:approve");
    const { id } = await context.params;
    return ok(await approveInterviewPlan(principal, id, await request.json()));
  } catch (error) {
    return apiError(error, requestId);
  }
}
