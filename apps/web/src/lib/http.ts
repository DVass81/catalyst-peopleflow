import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AccessError } from "./principal";
import { WorkflowRuleError } from "@catalyst/domain";
import { AppError } from "./errors";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function requireIdempotencyKey(request: Request): string {
  const key = request.headers.get("Idempotency-Key")?.trim();
  if (!key || key.length > 200) {
    throw new AppError(
      "IDEMPOTENCY_KEY_REQUIRED",
      "A valid Idempotency-Key header is required.",
      400,
    );
  }
  return key;
}

export function apiError(error: unknown, requestId: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Review the highlighted input.", requestId, fields: error.flatten().fieldErrors } },
      { status: 400 },
    );
  }
  if (error instanceof AccessError) {
    return NextResponse.json({ error: { code: "ACCESS_DENIED", message: error.message, requestId } }, { status: error.status });
  }
  if (error instanceof WorkflowRuleError) {
    const status = error.code === "VERSION_CONFLICT" ? 409 : 422;
    return NextResponse.json({ error: { code: error.code, message: error.message, requestId } }, { status });
  }
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, requestId } },
      { status: error.status },
    );
  }
  console.error(JSON.stringify({ level: "error", requestId, message: "API request failed", error: error instanceof Error ? error.message : "unknown" }));
  return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "The request could not be completed.", requestId } }, { status: 500 });
}
