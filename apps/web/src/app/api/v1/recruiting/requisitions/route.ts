import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { createJobRequisition } from "@/lib/recruiting-service";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:manage");
    return ok(await createJobRequisition(principal, await request.json()), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
