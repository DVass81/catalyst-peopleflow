import { randomUUID } from "node:crypto";
import { apiError, ok } from "@/lib/http";
import { ingestRecruitingWebhook } from "@/lib/recruiting-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; connectionId: string }> },
) {
  const requestId = randomUUID();
  try {
    const { tenantId, connectionId } = await context.params;
    return ok(await ingestRecruitingWebhook({
      tenantId,
      connectionId,
      rawBody: await request.text(),
      signature: request.headers.get("X-Catalyst-Signature"),
    }));
  } catch (error) {
    return apiError(error, requestId);
  }
}
