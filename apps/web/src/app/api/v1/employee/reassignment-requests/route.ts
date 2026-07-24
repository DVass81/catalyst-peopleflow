import { randomUUID } from "node:crypto";
import { requestEmployeeTaskReassignment } from "@/lib/employee-service";
import { apiError, ok, requireIdempotencyKey } from "@/lib/http";
import { requireEmployeePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requireEmployeePrincipal();
    const result = await requestEmployeeTaskReassignment(
      principal,
      await request.json(),
      requireIdempotencyKey(request),
    );
    return ok(result, result.replayed ? 200 : 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
