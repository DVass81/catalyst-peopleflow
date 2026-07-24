import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { getRecruitingGovernanceReport } from "@/lib/recruiting-service";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:read");
    return ok(await getRecruitingGovernanceReport(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}
