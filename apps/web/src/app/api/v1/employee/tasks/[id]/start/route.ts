import { randomUUID } from "node:crypto";
import { startEmployeeTask } from "@/lib/employee-service";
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
    const result = await startEmployeeTask(
      principal,
      id,
      await request.json(),
      requireIdempotencyKey(request),
    );
    return ok(result);
  } catch (error) {
    return apiError(error, requestId);
  }
}
