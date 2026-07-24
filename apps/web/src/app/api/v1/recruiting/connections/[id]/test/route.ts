import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { testRecruitingConnection } from "@/lib/recruiting-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:integrations");
    const { id } = await context.params;
    return ok(await testRecruitingConnection(principal, id));
  } catch (error) {
    return apiError(error, requestId);
  }
}
