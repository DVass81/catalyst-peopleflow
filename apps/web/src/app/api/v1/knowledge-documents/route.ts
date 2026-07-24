import { randomUUID } from "node:crypto";
import {
  createKnowledgeDocumentVersion,
  listKnowledgeDocuments,
} from "@/lib/knowledge-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "knowledge:manage");
    return ok(await listKnowledgeDocuments(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "knowledge:manage");
    return ok(await createKnowledgeDocumentVersion(principal, await request.formData()), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
