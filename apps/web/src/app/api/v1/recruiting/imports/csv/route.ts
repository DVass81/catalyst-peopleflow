import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, ok, requireIdempotencyKey } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";
import { importRecruitingCsv } from "@/lib/recruiting-service";

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "recruiting:integrations");
    const requisitionId = z.uuid().parse(new URL(request.url).searchParams.get("requisitionId"));
    return ok(
      await importRecruitingCsv(
        principal,
        requisitionId,
        await request.text(),
        requireIdempotencyKey(request),
      ),
      201,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
