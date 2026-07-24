import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { createRecruitingConnection } from "@/lib/recruiting-service";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:integrations");
    return ok(await createRecruitingConnection(principal, await request.json()), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
