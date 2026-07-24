"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";

type PortalView = "Home" | "Tasks" | "Concierge" | "Help";
type PortalTask = {
  id: string;
  title: string;
  stage: string;
  dueDate: string;
  state: string;
  blocking: boolean;
  required: boolean;
  version: number;
};
type PortalSnapshot = {
  tenant: {
    brandName: string;
    name: string;
    conciergeEnabled: boolean;
    safeActionsEnabled: boolean;
  };
  employee: {
    id: string;
    name: string;
    firstName: string;
    position: string;
    department: string;
    location: string;
    managerName: string | null;
    startDate: string;
  };
  workflow: {
    id: string;
    state: string;
    readiness: number;
    designation: string;
    remaining: number;
    blockers: number;
  } | null;
  tasks: PortalTask[];
  helpRequests: Array<{
    id: string;
    type: string;
    status: string;
    subject: string;
    createdAt: string;
  }>;
};
type ConciergeCitation = {
  id: string;
  sourceType: "POLICY" | "WORKFLOW";
  title: string;
  excerpt: string;
  href: string;
};
type ConciergeAction = {
  id: string;
  type: string;
  label: string;
  expiresAt: string;
  confirmRequired: boolean;
};
type ConciergeReply = {
  interactionId: string;
  conversationId: string;
  answer: string;
  citations: ConciergeCitation[];
  actions: ConciergeAction[];
  escalation: { required: boolean; reason: string; suggestedRole: string } | null;
  meta: { provider: string; model: string; grounded: boolean; latencyMs: number };
};
type ChatTurn = {
  id: string;
  question: string;
  reply: ConciergeReply;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as {
    data?: T;
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(body.error?.message ?? "The request could not be completed.");
  return body.data as T;
}

async function askConciergeStream(
  body: { question: string; conversationId?: string },
  onStatus: (message: string) => void,
): Promise<ConciergeReply> {
  const response = await fetch("/api/v1/employee/concierge/responses", {
    method: "POST",
    headers: {
      Accept: "text/event-stream",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    const payload = (await response.json()) as { error?: { message?: string } };
    throw new Error(payload.error?.message ?? "Catalyst could not answer right now.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let reply: ConciergeReply | undefined;
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const lines = block.split("\n");
      const event = lines.find((line) => line.startsWith("event: "))?.slice(7);
      const data = lines
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice(6))
        .join("\n");
      if (!event || !data) continue;
      const payload = JSON.parse(data) as {
        message?: string;
        data?: ConciergeReply;
        error?: { message?: string };
      };
      if (event === "status" && payload.message) onStatus(payload.message);
      if (event === "response" && payload.data) reply = payload.data;
      if (event === "error") {
        throw new Error(payload.error?.message ?? "Catalyst could not answer right now.");
      }
    }
    if (done) break;
  }
  if (!reply) throw new Error("Catalyst returned an incomplete response.");
  return reply;
}

function formatDate(value: string) {
  return new Date(`${value}T12:00:00.000Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function StatePill({ state }: { state: string }) {
  return <span className={`employeePill ${state.toLowerCase()}`}>{state.replaceAll("_", " ")}</span>;
}

export function EmployeePortal() {
  const [view, setView] = useState<PortalView>("Home");
  const [snapshot, setSnapshot] = useState<PortalSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conciergeStatus, setConciergeStatus] = useState("");

  const refresh = useCallback(async () => {
    try {
      setSnapshot(await api<PortalSnapshot>("/api/v1/employee/portal"));
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The employee portal is unavailable.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openTasks = useMemo(
    () => snapshot?.tasks.filter((task) => !["COMPLETED", "SKIPPED", "CANCELLED"].includes(task.state)) ?? [],
    [snapshot],
  );
  const nextTask = openTasks.find((task) => task.state === "READY");

  async function startTask(task: PortalTask) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/employee/tasks/${task.id}/start`, {
        method: "POST",
        headers: { "Idempotency-Key": `employee-start-${task.id}-v${task.version}` },
        body: JSON.stringify({ expectedVersion: task.version }),
      });
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The task could not be started.");
    } finally {
      setBusy(false);
    }
  }

  async function askConcierge(event: FormEvent) {
    event.preventDefault();
    const currentQuestion = question.trim();
    if (!currentQuestion) return;
    setBusy(true);
    setError("");
    setConciergeStatus("Connecting to your private onboarding workspace…");
    try {
      const reply = await askConciergeStream(
        { question: currentQuestion, conversationId },
        setConciergeStatus,
      );
      setConversationId(reply.conversationId);
      setTurns((current) => [
        ...current,
        { id: reply.interactionId, question: currentQuestion, reply },
      ]);
      setQuestion("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Catalyst could not answer right now.");
    } finally {
      setConciergeStatus("");
      setBusy(false);
    }
  }

  async function confirmAction(action: ConciergeAction) {
    setBusy(true);
    setError("");
    try {
      const confirmed = await api<{ result?: { href?: string } }>(
        `/api/v1/employee/concierge/actions/${action.id}/confirm`,
        {
        method: "POST",
        headers: { "Idempotency-Key": `concierge-action-${action.id}` },
        },
      );
      await refresh();
      setTurns((current) =>
        current.map((turn) => ({
          ...turn,
          reply: {
            ...turn.reply,
            actions: turn.reply.actions.filter((candidate) => candidate.id !== action.id),
          },
        })),
      );
      if (confirmed.result?.href) {
        setView("Tasks");
        const target = confirmed.result.href.split("#")[1];
        if (target) {
          window.setTimeout(() => document.getElementById(target)?.focus(), 0);
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The action could not be confirmed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitHelp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const idempotencyKey =
      form.dataset.idempotencyKey ?? `help-${crypto.randomUUID()}`;
    form.dataset.idempotencyKey = idempotencyKey;
    setBusy(true);
    setError("");
    const data = new FormData(form);
    try {
      await api("/api/v1/employee/help-requests", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          subject: data.get("subject"),
          description: data.get("description"),
        }),
      });
      form.reset();
      delete form.dataset.idempotencyKey;
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="employeeShell">
      <header className="employeeHeader">
        <Link className="employeeBrand" href="/employee" aria-label="Catalyst Innovations PeopleFlow employee home">
          <Image className="employeeBrandMark" src="/brand/catalyst-innovations-mark.svg" alt="" width={38} height={38} priority />
          <span className="employeeBrandWordmark">
            <span className="employeeBrandName">Catalyst</span>
            <span className="employeeBrandDivision">Innovations</span>
            <small>PeopleFlow</small>
          </span>
        </Link>
        <div className="employeeHeaderMeta">
          <span>{snapshot?.tenant.name ?? "Employee onboarding"}</span>
          <Link href="/" className="employeeAdminLink">Admin workspace</Link>
        </div>
      </header>

      <main className="employeeMain">
        <div className="employeeSafety">
          <strong>Private onboarding workspace.</strong> Do not enter medical, banking, payroll, or government-ID information in the concierge.
        </div>
        {error && <div className="employeeError" role="alert">{error}</div>}
        {!snapshot && !error && <div className="employeeLoading">Preparing your onboarding workspace…</div>}

        {snapshot && (
          <>
            {view === "Home" && (
              <section>
                <div className="employeeHero">
                  <div>
                    <span className="employeeEyebrow">Your Day One plan</span>
                    <h1>Welcome, {snapshot.employee.firstName}.</h1>
                    <p>
                      Everything you need before {formatDate(snapshot.employee.startDate)}, organized in one calm, reliable place.
                    </p>
                  </div>
                  <div className="readinessDial" id="readiness" style={{ "--progress": `${snapshot.workflow?.readiness ?? 0}%` } as React.CSSProperties}>
                    <div>
                      <strong>{snapshot.workflow?.readiness ?? 0}%</strong>
                      <span>Day One ready</span>
                    </div>
                  </div>
                </div>

                <div className="employeeSummaryGrid">
                  <article className="employeeSummaryCard">
                    <span>Start date</span>
                    <strong>{formatDate(snapshot.employee.startDate)}</strong>
                    <small>{snapshot.employee.location}</small>
                  </article>
                  <article className="employeeSummaryCard">
                    <span>Open tasks</span>
                    <strong>{openTasks.length}</strong>
                    <small>{snapshot.workflow?.blockers ?? 0} Day One blocker(s)</small>
                  </article>
                  <article className="employeeSummaryCard">
                    <span>Your contact</span>
                    <strong>{snapshot.employee.managerName ?? "HR onboarding team"}</strong>
                    <small>{snapshot.employee.department}</small>
                  </article>
                </div>

                <div className="employeeTwoColumn">
                  <article className="employeeCard employeeNextCard">
                    <div className="employeeCardHeading">
                      <div>
                        <span className="employeeEyebrow">Next best step</span>
                        <h2>{nextTask?.title ?? "You’re caught up"}</h2>
                      </div>
                      {nextTask && <StatePill state={nextTask.state} />}
                    </div>
                    {nextTask ? (
                      <>
                        <p>{nextTask.stage} · Due {formatDate(nextTask.dueDate)}{nextTask.blocking ? " · Day One blocker" : ""}</p>
                        <button className="employeePrimary" disabled={busy} onClick={() => void startTask(nextTask)}>
                          Start this task
                        </button>
                      </>
                    ) : (
                      <p>No employee task is ready right now. We’ll surface the next one as soon as its prerequisites are complete.</p>
                    )}
                  </article>
                  <article className="employeeCard employeeAskCard">
                    <span className="employeeEyebrow">Catalyst concierge</span>
                    <h2>Need a clear answer?</h2>
                    <p>Ask about your tasks, first day, or an approved company policy. Every policy answer includes its source.</p>
                    <button className="employeeSecondary" onClick={() => setView("Concierge")}>
                      Ask Catalyst
                    </button>
                  </article>
                </div>
              </section>
            )}

            {view === "Tasks" && (
              <section>
                <span className="employeeEyebrow">Your onboarding</span>
                <h1>Tasks and milestones</h1>
                <p className="employeeLead">Only tasks your organization has made visible to you appear here.</p>
                <div className="employeeTaskList">
                  {snapshot.tasks.map((task) => (
                    <article className="employeeTaskCard" id={`task-${task.id}`} key={task.id} tabIndex={-1}>
                      <div className={`employeeTaskState ${task.state.toLowerCase()}`} aria-hidden="true" />
                      <div>
                        <div className="employeeTaskTitle">
                          <h2>{task.title}</h2>
                          <StatePill state={task.state} />
                        </div>
                        <p>{task.stage} · Due {formatDate(task.dueDate)}{task.blocking ? " · Day One blocker" : ""}</p>
                      </div>
                      {task.state === "READY" && (
                        <button className="employeePrimary compact" disabled={busy} onClick={() => void startTask(task)}>
                          Start
                        </button>
                      )}
                    </article>
                  ))}
                  {!snapshot.tasks.length && <div className="employeeEmpty">No employee tasks have been assigned yet.</div>}
                </div>
              </section>
            )}

            {view === "Concierge" && (
              <section className="conciergeLayout">
                <div className="conciergeIntro">
                  <span className="employeeEyebrow">Grounded employee support</span>
                  <h1>Ask Catalyst</h1>
                  <p>Answers come only from your onboarding facts and approved company policies. Unsupported questions go to a person.</p>
                  <div className="conciergeTrust">
                    <span>✓ Cited policy answers</span>
                    <span>✓ Employee-scoped access</span>
                    <span>✓ Human escalation</span>
                  </div>
                </div>
                <div className="conciergePanel">
                  {!turns.length && (
                    <div className="conciergeWelcome">
                      <span className="conciergeOrb">C</span>
                      <h2>What can I help you understand?</h2>
                      <div className="conciergePrompts">
                        {[
                          "What tasks do I need to complete?",
                          "What should I expect on my first day?",
                          "Which onboarding item is due next?",
                        ].map((prompt) => (
                          <button key={prompt} onClick={() => setQuestion(prompt)}>{prompt}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="conciergeTranscript" aria-live="polite">
                    {turns.map((turn) => (
                      <div className="conciergeTurn" key={turn.id}>
                        <div className="conciergeQuestion">{turn.question}</div>
                        <div className="conciergeAnswer">
                          <div className="conciergeAnswerHeader">
                            <span className="conciergeOrb small">C</span>
                            <strong>Catalyst concierge</strong>
                            <span className={turn.reply.meta.grounded ? "grounded" : "escalated"}>
                              {turn.reply.meta.grounded ? "Grounded" : "Escalated"}
                            </span>
                          </div>
                          <p>{turn.reply.answer}</p>
                          {turn.reply.citations.length > 0 && (
                            <div className="conciergeSources">
                              <strong>Sources</strong>
                              {turn.reply.citations.map((citation) => (
                                <a id={`source-${citation.id}`} href={citation.href} key={citation.id}>
                                  <span>{citation.sourceType === "POLICY" ? "Policy" : "Workflow"}</span>
                                  <strong>{citation.title}</strong>
                                  <small>{citation.excerpt}</small>
                                </a>
                              ))}
                            </div>
                          )}
                          {turn.reply.actions.length > 0 && (
                            <div className="conciergeActions">
                              {turn.reply.actions.map((action) => (
                                <button
                                  className="employeePrimary"
                                  disabled={busy}
                                  key={action.id}
                                  onClick={() => void confirmAction(action)}
                                >
                                  Confirm · {action.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                    {conciergeStatus && <div className="conciergeThinking">{conciergeStatus}</div>}
                  </div>
                  <form className="conciergeComposer" onSubmit={(event) => void askConcierge(event)}>
                    <label htmlFor="concierge-question">Ask about onboarding or an approved policy</label>
                    <div>
                      <textarea
                        id="concierge-question"
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        maxLength={1000}
                        rows={2}
                        placeholder="What do I need for my first day?"
                        disabled={!snapshot.tenant.conciergeEnabled || busy}
                      />
                      <button className="employeePrimary" disabled={!question.trim() || busy || !snapshot.tenant.conciergeEnabled}>
                        Ask
                      </button>
                    </div>
                    <small>AI-generated answers can be wrong. Verify important decisions with HR.</small>
                  </form>
                </div>
              </section>
            )}

            {view === "Help" && (
              <section>
                <span className="employeeEyebrow">Human support</span>
                <h1>Ask your onboarding team</h1>
                <p className="employeeLead">Use this for anything Catalyst cannot verify or for a personal situation that needs a person.</p>
                <div className="employeeTwoColumn">
                  <form className="employeeCard employeeHelpForm" onSubmit={(event) => void submitHelp(event)}>
                    <label htmlFor="help-subject">What do you need help with?</label>
                    <input id="help-subject" name="subject" maxLength={140} required placeholder="First-day arrival question" />
                    <label htmlFor="help-description">Details</label>
                    <textarea id="help-description" name="description" maxLength={2000} rows={6} required />
                    <button className="employeePrimary" disabled={busy}>Send to HR</button>
                  </form>
                  <article className="employeeCard">
                    <h2>Recent requests</h2>
                    <div className="employeeRequestList">
                      {snapshot.helpRequests.map((request) => (
                        <div key={request.id}>
                          <StatePill state={request.status} />
                          <strong>{request.subject}</strong>
                          <small>{new Date(request.createdAt).toLocaleDateString()}</small>
                        </div>
                      ))}
                      {!snapshot.helpRequests.length && <p>No open help requests.</p>}
                    </div>
                  </article>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <nav className="employeeBottomNav" aria-label="Employee portal navigation">
        {(["Home", "Tasks", "Concierge", "Help"] as PortalView[]).map((item) => (
          <button
            key={item}
            className={view === item ? "active" : ""}
            onClick={() => setView(item)}
            aria-current={view === item ? "page" : undefined}
          >
            <span aria-hidden="true">{item === "Home" ? "⌂" : item === "Tasks" ? "✓" : item === "Concierge" ? "✦" : "?"}</span>
            {item === "Concierge" ? "Ask" : item}
          </button>
        ))}
      </nav>
    </div>
  );
}
