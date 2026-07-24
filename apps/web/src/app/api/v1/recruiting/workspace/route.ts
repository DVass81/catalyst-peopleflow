import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { getRecruitingWorkspace } from "@/lib/recruiting-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:read");
    return ok(await getRecruitingWorkspace(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}
