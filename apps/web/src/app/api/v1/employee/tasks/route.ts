import { randomUUID } from "node:crypto";
import { getEmployeePortalSnapshot } from "@/lib/employee-service";
import { apiError, ok } from "@/lib/http";
import { requireEmployeePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = randomUUID();
  try {
    const principal = await requireEmployeePrincipal();
    const snapshot = await getEmployeePortalSnapshot(principal);
    return ok({ tasks: snapshot.tasks, workflow: snapshot.workflow });
  } catch (error) {
    return apiError(error, requestId);
  }
}
