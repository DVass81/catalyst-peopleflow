import { verifyWebhook } from "@clerk/backend/webhooks";
import { activateAcceptedEmployeeInvitation } from "@/lib/employee-invitation-service";

export const dynamic = "force-dynamic";

function invitationMetadata(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const metadata = value as Record<string, unknown>;
  if (
    metadata.catalystAccess !== "employee-portal" ||
    typeof metadata.catalystTenantId !== "string" ||
    typeof metadata.catalystEmployeeId !== "string"
  ) {
    return null;
  }
  return {
    tenantId: metadata.catalystTenantId,
    employeeId: metadata.catalystEmployeeId,
  };
}

export async function POST(request: Request) {
  try {
    const event = await verifyWebhook(request);
    if (event.type === "organizationInvitation.accepted") {
      const metadata = invitationMetadata(event.data.public_metadata);
      if (!metadata) return Response.json({ received: true, ignored: true });
      await activateAcceptedEmployeeInvitation({
        invitationId: event.data.id,
        clerkOrganizationId: event.data.organization_id,
        clerkUserId: event.data.user_id,
        email: event.data.email_address,
        tenantId: metadata.tenantId,
        employeeId: metadata.employeeId,
      });
    }
    return Response.json({ received: true });
  } catch {
    return Response.json({ error: "Webhook verification or processing failed." }, { status: 400 });
  }
}
