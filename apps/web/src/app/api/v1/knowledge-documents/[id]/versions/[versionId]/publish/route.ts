import { randomUUID } from "node:crypto";
import { publishKnowledgeDocumentVersion } from "@/lib/knowledge-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; versionId: string }> },
) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "knowledge:publish");
    const { id, versionId } = await context.params;
    return ok(await publishKnowledgeDocumentVersion(principal, id, versionId));
  } catch (error) {
    return apiError(error, requestId);
  }
}
