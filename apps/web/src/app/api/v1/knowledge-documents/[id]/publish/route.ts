import { randomUUID } from "node:crypto";
import { z } from "zod";
import { publishKnowledgeDocumentVersion } from "@/lib/knowledge-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

const publishInput = z.object({
  versionId: z.uuid(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "knowledge:publish");
    const { id } = await context.params;
    const input = publishInput.parse(await request.json());
    return ok(await publishKnowledgeDocumentVersion(principal, id, input.versionId));
  } catch (error) {
    return apiError(error, requestId);
  }
}
