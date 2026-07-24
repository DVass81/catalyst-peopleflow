import { randomUUID } from "node:crypto";
import { apiError, ok, requireIdempotencyKey } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { importRecruitingApplications } from "@/lib/recruiting-service";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:integrations");
    return ok(
      await importRecruitingApplications(
        principal,
        await request.json(),
        requireIdempotencyKey(request),
      ),
      201,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
