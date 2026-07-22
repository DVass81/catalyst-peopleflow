import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { launchEmployeeWorkflow } from "@/lib/workspace-service";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "workflows:launch");
    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey || idempotencyKey.length > 200) {
      return Response.json({ error: { code: "IDEMPOTENCY_KEY_REQUIRED", message: "A valid Idempotency-Key header is required.", requestId } }, { status: 400 });
    }
    const result = await launchEmployeeWorkflow(principal, await request.json(), idempotencyKey);
    return ok(result, result.replayed ? 200 : 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}

