import { randomUUID } from "node:crypto";
import {
  createNotificationTemplate,
  listNotificationTemplates,
} from "@/lib/automation-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "automation:manage");
    return ok(await listNotificationTemplates(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "automation:manage");
    return ok(await createNotificationTemplate(principal, await request.json()), 201);
  } catch (error) {
    return apiError(error, requestId);
  }
}
