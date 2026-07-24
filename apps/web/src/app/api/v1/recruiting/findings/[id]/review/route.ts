import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { reviewCandidateFinding } from "@/lib/recruiting-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:review");
    const { id } = await context.params;
    return ok(await reviewCandidateFinding(principal, id, await request.json()));
  } catch (error) {
    return apiError(error, requestId);
  }
}
