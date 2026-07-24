import { randomUUID } from "node:crypto";
import { createConciergeResponse } from "@/lib/concierge-service";
import { apiError, ok } from "@/lib/http";
import { requireEmployeePrincipal } from "@/lib/principal";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  const requestId = randomUUID();
  try {
    const principal = await requireEmployeePrincipal();
    const input = await request.json();
    if (!request.headers.get("Accept")?.includes("text/event-stream")) {
      return ok(await createConciergeResponse(principal, input), 201);
    }

    const encoder = new TextEncoder();
    const event = (name: string, value: unknown) =>
      encoder.encode(`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          event("status", {
            message: "Checking your authorized workflow and policy sources…",
            requestId,
          }),
        );
        void createConciergeResponse(principal, input)
          .then((data) => {
            controller.enqueue(event("response", { data }));
            controller.close();
          })
          .catch(async (error) => {
            const response = apiError(error, requestId);
            controller.enqueue(event("error", await response.json()));
            controller.close();
          });
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return apiError(error, requestId);
  }
}
