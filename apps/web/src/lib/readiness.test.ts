import { describe, expect, it } from "vitest";
import { summarizeReadiness } from "./readiness";

describe("readiness summary", () => {
  it("excludes optional tasks and lets blockers override the percentage", () => {
    expect(
      summarizeReadiness([
        { required: true, blocking: false, state: "COMPLETED" },
        { required: true, blocking: true, state: "READY" },
        { required: false, blocking: false, state: "READY" },
      ]),
    ).toEqual({ readiness: 50, blockers: 1, remaining: 1, designation: "BLOCKED" });
  });

  it("reports ready when every required task is resolved", () => {
    expect(
      summarizeReadiness([
        { required: true, blocking: true, state: "COMPLETED" },
        { required: true, blocking: false, state: "SKIPPED" },
      ]),
    ).toMatchObject({ readiness: 100, blockers: 0, designation: "READY" });
  });
});

