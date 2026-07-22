export interface ReadinessTask {
  required: boolean;
  blocking: boolean;
  state: string;
}

export interface ReadinessSummary {
  readiness: number;
  blockers: number;
  remaining: number;
  designation: "BLOCKED" | "READY" | "IN_PROGRESS";
}

export function summarizeReadiness(tasks: ReadinessTask[]): ReadinessSummary {
  const required = tasks.filter((task) => task.required);
  const completed = required.filter((task) => task.state === "COMPLETED" || task.state === "SKIPPED");
  const blockers = required.filter((task) => task.blocking && task.state !== "COMPLETED" && task.state !== "SKIPPED").length;
  const readiness = required.length ? Math.round((completed.length / required.length) * 100) : 0;
  return {
    readiness,
    blockers,
    remaining: required.length - completed.length,
    designation: blockers ? "BLOCKED" : readiness === 100 ? "READY" : "IN_PROGRESS",
  };
}

