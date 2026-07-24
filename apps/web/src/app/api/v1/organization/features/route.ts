import { randomUUID } from "node:crypto";
import {
  getOrganizationFeatures,
  updateOrganizationFeatures,
} from "@/lib/feature-service";
import { apiError, ok } from "@/lib/http";
import { requirePermission, requirePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "automation:manage");
    return ok(await getOrganizationFeatures(principal));
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function PATCH(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requirePrincipal();
    requirePermission(principal, "automation:manage");
    return ok(await updateOrganizationFeatures(principal, await request.json()));
  } catch (error) {
    return apiError(error, requestId);
  }
}
