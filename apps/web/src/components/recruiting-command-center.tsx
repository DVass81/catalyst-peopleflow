"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Criterion = {
  id: string;
  key: string;
  label: string;
  description: string;
  importance: "REQUIRED" | "PREFERRED";
};

type Finding = {
  id: string;
  criterionId: string;
  criterionLabel: string;
  importance: "REQUIRED" | "PREFERRED";
  decision: "MEETS" | "DOES_NOT_MEET" | "UNCLEAR";
  rationale: string;
  confidence: number;
  citations: { segmentId: string; excerpt: string }[];
  review: {
    decision: "CONFIRMED" | "OVERRIDDEN" | "NEEDS_MORE_INFO";
    overrideDecision: "MEETS" | "DOES_NOT_MEET" | "UNCLEAR" | null;
    reason: string;
  } | null;
};

type RecruitingApplication = {
  id: string;
  candidateName: string;
  requisitionTitle: string;
  source: string;
  stage: string;
  appliedAt: string;
  version: number;
  documentState: string | null;
  warnings: string[];
  evidenceRunId: string | null;
  findings: Finding[];
  interviewPlan: {
    id: string;
    state: "DRAFT" | "APPROVED" | "COMPLETED" | "CANCELLED";
    version: number;
    kit: {
      title: string;
      instructions: string[];
      questions: Array<{
        id: string;
        criterionId: string;
        criterionLabel: string;
        importance: "REQUIRED" | "PREFERRED";
        question: string;
        evidenceAnchor: "MEETS" | "DOES_NOT_MEET" | "UNCLEAR";
        scorecard: string[];
      }>;
    };
  } | null;
};

type RecruitingSnapshot = {
  features: {
    recruitingIntelligenceEnabled: boolean;
    recruitingSafeActionsEnabled: boolean;
  };
  metrics: {
    activeRequisitions: number;
    applications: number;
    awaitingEvidence: number;
    approvals: number;
  };
  stageCounts: Record<string, number>;
  governance: {
    reviewCoverage: number;
    overrideRate: number;
    unclearRequired: number;
    automatedDispositions: number;
  };
  requisitions: {
    id: string;
    title: string;
    departmentName: string;
    locationName: string;
    state: string;
    applicationCount: number;
    criteria: Criterion[];
  }[];
  applications: RecruitingApplication[];
  approvals: {
    id: string;
    type: string;
    status: string;
    version: number;
    candidateName: string;
    requisitionTitle: string;
    expiresAt: string;
  }[];
  connections: {
    id: string;
    provider: string;
    name: string;
    state: string;
    lastHealthyAt: string | null;
    lastErrorCode: string | null;
  }[];
};

type Option = { id: string; name: string };
type TemplateOption = { id: string; name: string; version: number };
type ArchitectDraft = {
  title: string;
  departmentName: string;
  locationName: string;
  employmentType: string;
  description: string;
  criteria: Array<{
    key: string;
    label: string;
    description: string;
    importance: "REQUIRED" | "PREFERRED";
  }>;
  warnings: string[];
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as { data?: T; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "The request could not be completed.");
  return body.data as T;
}

function EvidenceBadge({ decision }: { decision: string }) {
  return <span className={`evidenceBadge ${decision.toLowerCase()}`}>{decision.replaceAll("_", " ")}</span>;
}

function Funnel({ counts }: { counts: Record<string, number> }) {
  const stages = ["NEW", "REVIEW", "INTERVIEW", "OFFER", "HIRED"];
  const max = Math.max(1, ...stages.map((stage) => counts[stage] ?? 0));
  return (
    <div className="recruitingFunnel" aria-label="Application funnel">
      {stages.map((stage, index) => {
        const count = counts[stage] ?? 0;
        return (
          <div className="funnelStage" key={stage}>
            <div className="funnelTop">
              <span>{stage}</span>
              <strong>{count}</strong>
            </div>
            <div className="funnelTrack">
              <span style={{ width: `${Math.max(8, (count / max) * 100)}%` }} />
            </div>
            {index < stages.length - 1 && <span className="funnelArrow" aria-hidden="true">→</span>}
          </div>
        );
      })}
    </div>
  );
}

export function RecruitingCommandCenter({
  departments,
  locations,
  templates,
}: {
  departments: Option[];
  locations: Option[];
  templates: TemplateOption[];
}) {
  const [snapshot, setSnapshot] = useState<RecruitingSnapshot | null>(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showRequisition, setShowRequisition] = useState(false);
  const [showHandoff, setShowHandoff] = useState(false);
  const [architectDraft, setArchitectDraft] = useState<ArchitectDraft | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api<RecruitingSnapshot>("/api/v1/recruiting/workspace");
      setSnapshot(data);
      setSelectedApplicationId((current) =>
        current && data.applications.some((item) => item.id === current)
          ? current
          : data.applications[0]?.id ?? null,
      );
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Recruiting intelligence is unavailable.");
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const mutate = async (operation: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await operation();
      setMessage(success);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const selected = useMemo(
    () => snapshot?.applications.find((item) => item.id === selectedApplicationId) ?? null,
    [snapshot, selectedApplicationId],
  );

  const createRequisition = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const criteria = String(form.get("criteria") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [importance, key, label, ...description] = line.split("|").map((value) => value.trim());
        return { importance, key, label, description: description.join(" | ") };
      });
    await mutate(
      () => api("/api/v1/recruiting/requisitions", {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          departmentName: form.get("departmentName"),
          locationName: form.get("locationName"),
          employmentType: form.get("employmentType"),
          sourceProvider: "CSV",
          description: form.get("description"),
          criteria,
        }),
      }),
      "The requisition and evidence rubric are ready.",
    );
    setShowRequisition(false);
  };

  const generateArchitectDraft = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        draft: ArchitectDraft;
        provider: string;
        model: string;
      }>("/api/v1/recruiting/requisitions/draft", {
        method: "POST",
        body: JSON.stringify({
          title: "Production Welder",
          departmentName: "Operations",
          locationName: "Plant A — Cleveland",
          employmentType: "Full-time",
          context: "Produce specification-compliant welds, follow approved safety and quality procedures, interpret work instructions, and communicate production risks.",
        }),
      });
      setArchitectDraft(result.draft);
      setMessage(`An editable ${result.provider} draft is ready. Review every criterion before creating the requisition.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The job architect could not generate a draft.");
    } finally {
      setBusy(false);
    }
  };

  const importSyntheticCandidates = async () => {
    const requisition = snapshot?.requisitions[0];
    if (!requisition) {
      setError("Create a requisition before importing the synthetic candidate set.");
      return;
    }
    const appliedAt = new Date().toISOString();
    const candidates = [
      {
        externalCandidateId: "synthetic-candidate-ava",
        externalApplicationId: `synthetic-application-ava-${requisition.id}`,
        displayName: "Ava Martinez",
        stage: "REVIEW",
        resumeText: "PROFESSIONAL SUMMARY\nProduction welder with seven years of structural fabrication experience.\n\nCERTIFICATIONS\nAWS D1.1 certified welder. OSHA 10-hour General Industry.\n\nEXPERIENCE\nPerformed MIG and TIG welding from blueprints and maintained documented first-pass quality above 97%.",
      },
      {
        externalCandidateId: "synthetic-candidate-noah",
        externalApplicationId: `synthetic-application-noah-${requisition.id}`,
        displayName: "Noah Williams",
        stage: "REVIEW",
        resumeText: "EXPERIENCE\nThree years in warehouse operations and one year assisting a fabrication team.\n\nSKILLS\nHand tools, material handling, safety inspections. Interested in completing formal welding certification.",
      },
      {
        externalCandidateId: "synthetic-candidate-maya",
        externalApplicationId: `synthetic-application-maya-${requisition.id}`,
        displayName: "Maya Chen",
        stage: "HIRED",
        resumeText: "CERTIFICATIONS\nCurrent AWS Certified Welding Inspector credential and OSHA 30.\n\nEXPERIENCE\nEight years of MIG, TIG, and structural welding. Led daily quality checks and mentored four apprentices.",
      },
    ];
    await mutate(
      () => api("/api/v1/recruiting/applications/import", {
        method: "POST",
        headers: { "Idempotency-Key": `synthetic-import-${requisition.id}` },
        body: JSON.stringify({
          applications: candidates.map((candidate) => ({
            requisitionId: requisition.id,
            sourceProvider: "CSV",
            sourceLabel: "Synthetic CSV",
            email: null,
            appliedAt,
            resumeFileName: `${candidate.displayName.toLowerCase().replaceAll(" ", "-")}-resume.txt`,
            ...candidate,
          })),
        }),
      }),
      "Three synthetic applications were imported without real candidate data.",
    );
  };

  const analyze = async (application: RecruitingApplication) => {
    await mutate(
      () => api(`/api/v1/recruiting/applications/${application.id}/evidence`, {
        method: "POST",
        headers: { "Idempotency-Key": `evidence-${application.id}-${application.version}` },
      }),
      "The evidence matrix is ready for human review.",
    );
  };

  const createInterviewKit = async (application: RecruitingApplication) => {
    await mutate(
      () => api(`/api/v1/recruiting/applications/${application.id}/interview-plan`, {
        method: "POST",
      }),
      "A structured interview kit is ready for recruiter approval.",
    );
  };

  const approveInterviewKit = async (application: RecruitingApplication) => {
    const interviewPlan = application.interviewPlan;
    if (!interviewPlan) return;
    await mutate(
      () => api(`/api/v1/recruiting/interview-plans/${interviewPlan.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: interviewPlan.version }),
      }),
      "The structured interview kit was approved for consistent use.",
    );
  };

  const review = async (
    finding: Finding,
    decision: "CONFIRMED" | "NEEDS_MORE_INFO",
  ) => {
    await mutate(
      () => api(`/api/v1/recruiting/findings/${finding.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason:
            decision === "CONFIRMED"
              ? "Recruiter confirmed the cited evidence against the approved criterion."
              : "Recruiter requires additional job-related evidence before confirming this criterion.",
        }),
      }),
      "The recruiter review was recorded.",
    );
  };

  const createConnection = async (provider: "GENERIC_WEBHOOK" | "GREENHOUSE" | "LEVER") => {
    await mutate(
      () => api("/api/v1/recruiting/connections", {
        method: "POST",
        body: JSON.stringify({
          provider,
          name: `${provider.replaceAll("_", " ")} intake`,
          partnerApproved: false,
          mode: provider === "GENERIC_WEBHOOK" ? "WEBHOOK" : "API",
        }),
      }),
      `${provider.replaceAll("_", " ")} connection created.`,
    );
  };

  const testConnection = async (connection: RecruitingSnapshot["connections"][number]) => {
    await mutate(
      () => api(`/api/v1/recruiting/connections/${connection.id}/test`, { method: "POST" }),
      `${connection.name} health check completed.`,
    );
  };

  const downloadGovernanceReport = async () => {
    setBusy(true);
    setError("");
    try {
      const report = await api<Record<string, unknown>>("/api/v1/recruiting/governance/report");
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = `peopleflow-recruiting-governance-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(href);
      setMessage("The audit-ready governance report was downloaded.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The governance report could not be generated.");
    } finally {
      setBusy(false);
    }
  };

  const proposeHandoff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    await mutate(
      () => api(`/api/v1/recruiting/applications/${selected.id}/handoff`, {
        method: "POST",
        headers: { "Idempotency-Key": `handoff-${selected.id}` },
        body: JSON.stringify(Object.fromEntries(form)),
      }),
      "The onboarding handoff is awaiting human approval.",
    );
    setShowHandoff(false);
  };

  const decideApproval = async (approval: RecruitingSnapshot["approvals"][number], decision: "APPROVE" | "REJECT") => {
    await mutate(
      () => api(`/api/v1/recruiting/approvals/${approval.id}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          expectedVersion: approval.version,
          reason:
            decision === "APPROVE"
              ? "Authorized reviewer confirmed the ATS hire and onboarding attributes."
              : "Authorized reviewer rejected this handoff pending correction.",
        }),
      }),
      decision === "APPROVE"
        ? "The employee and onboarding workflow were created."
        : "The handoff was rejected without creating an employee.",
    );
  };

  if (!snapshot && !error) return <div className="empty">Loading recruiting intelligence…</div>;

  return (
    <>
      <div className="recruitingHero">
        <div>
          <div className="eyebrow">Recruiting intelligence</div>
          <h1>Evidence, not black-box scores</h1>
          <p className="lead">
            Turn ATS applications into cited qualification evidence, recruiter decisions, and a controlled onboarding handoff.
          </p>
        </div>
        <div className="heroActions">
          <button className="button" disabled={busy} onClick={() => void importSyntheticCandidates()}>
            Import synthetic candidates
          </button>
          <button className="button primary" onClick={() => setShowRequisition(true)}>
            New requisition
          </button>
        </div>
      </div>
      {error && <div className="alert" role="alert"><strong>Recruiting action needs attention</strong><br />{error}</div>}
      {message && <div className="success" role="status">{message}</div>}
      {snapshot && (
        <>
          <section className="attentionPanel">
            <div>
              <span className="attentionKicker">NEEDS ATTENTION NOW</span>
              <strong>{snapshot.metrics.approvals + snapshot.metrics.awaitingEvidence}</strong>
              <p>applications need evidence or an authorized decision</p>
            </div>
            <div className="attentionStats">
              <span><strong>{snapshot.metrics.activeRequisitions}</strong> active requisitions</span>
              <span><strong>{snapshot.metrics.applications}</strong> applications</span>
              <span><strong>{snapshot.metrics.approvals}</strong> approvals</span>
            </div>
          </section>
          <Funnel counts={snapshot.stageCounts} />

          {showRequisition && (
            <form key={architectDraft ? JSON.stringify(architectDraft) : "manual"} className="panel formGrid recruitingForm" onSubmit={(event) => void createRequisition(event)}>
              <div className="panelHeader formWide">
                <div><h2>Create an evidence-first requisition</h2><p>Criteria are job-related and individually reviewable.</p></div>
                <button type="button" className="button architectButton" disabled={busy} onClick={() => void generateArchitectDraft()}>Generate editable AI draft</button>
              </div>
              {architectDraft?.warnings.map((warning) => <div className="architectWarning formWide" key={warning}>{warning}</div>)}
              <div className="field"><label htmlFor="requisition-title">Title</label><input id="requisition-title" name="title" required defaultValue={architectDraft?.title ?? "Production Welder"} /></div>
              <div className="field"><label htmlFor="requisition-department">Department</label><input id="requisition-department" name="departmentName" required defaultValue={architectDraft?.departmentName ?? "Operations"} /></div>
              <div className="field"><label htmlFor="requisition-location">Location</label><input id="requisition-location" name="locationName" required defaultValue={architectDraft?.locationName ?? "Plant A — Cleveland"} /></div>
              <div className="field"><label htmlFor="requisition-type">Employment type</label><select id="requisition-type" name="employmentType" defaultValue={architectDraft?.employmentType ?? "Full-time"}><option>Full-time</option><option>Part-time</option><option>Contractor</option></select></div>
              <div className="field formWide"><label htmlFor="requisition-description">Job description</label><textarea id="requisition-description" name="description" rows={4} required defaultValue={architectDraft?.description ?? "Produce safe, specification-compliant structural welds in a manufacturing environment while following approved quality and safety procedures."} /></div>
              <div className="field formWide"><label htmlFor="requisition-criteria">Evidence rubric</label><textarea id="requisition-criteria" name="criteria" rows={5} required defaultValue={architectDraft ? architectDraft.criteria.map((item) => `${item.importance} | ${item.key} | ${item.label} | ${item.description}`).join("\n") : "REQUIRED | welding-certification | Welding certification | Current job-related AWS welding certification\nREQUIRED | mig-tig-experience | MIG or TIG experience | Documented production experience using MIG or TIG processes\nPREFERRED | blueprint-reading | Blueprint reading | Experience interpreting fabrication drawings and weld symbols"} /><small>One per line: REQUIRED or PREFERRED | key | label | evidence definition</small></div>
              <div className="formActions formWide"><button type="button" className="button" onClick={() => setShowRequisition(false)}>Cancel</button><button className="button primary" disabled={busy}>Create requisition</button></div>
            </form>
          )}

          <div className="candidateWorkspace">
            <section className="candidateList panel">
              <div className="panelHeader"><div><h2>Application queue</h2><p>Choose a candidate to inspect cited evidence.</p></div></div>
              {snapshot.applications.map((application) => (
                <button
                  className={`candidateListItem ${selected?.id === application.id ? "selected" : ""}`}
                  key={application.id}
                  onClick={() => {
                    setSelectedApplicationId(application.id);
                    setShowHandoff(false);
                  }}
                >
                  <span className="candidateInitials">{application.candidateName.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span>
                  <span><strong>{application.candidateName}</strong><small>{application.requisitionTitle} · {application.source}</small></span>
                  <span className={`stagePill ${application.stage.toLowerCase()}`}>{application.stage}</span>
                </button>
              ))}
              {!snapshot.applications.length && <div className="empty">Import a synthetic candidate set to test the evidence workspace.</div>}
            </section>

            <section className="evidenceWorkspace panel">
              {selected ? (
                <>
                  <div className="candidateHeader">
                    <div>
                      <span className="eyebrow">Candidate evidence workspace</span>
                      <h2>{selected.candidateName}</h2>
                      <p>{selected.requisitionTitle} · Applied {new Date(selected.appliedAt).toLocaleDateString()}</p>
                    </div>
                    <div className="heroActions">
                      <span className={`stagePill ${selected.stage.toLowerCase()}`}>{selected.stage}</span>
                      {!selected.evidenceRunId && <button className="button primary" disabled={busy || selected.documentState !== "READY"} onClick={() => void analyze(selected)}>Analyze evidence</button>}
                      {["REVIEW", "INTERVIEW", "OFFER"].includes(selected.stage) && !selected.interviewPlan && <button className="button" disabled={busy} onClick={() => void createInterviewKit(selected)}>Create interview kit</button>}
                      {selected.stage === "HIRED" && snapshot.features.recruitingSafeActionsEnabled && <button className="button" onClick={() => setShowHandoff(true)}>Prepare onboarding</button>}
                    </div>
                  </div>
                  {selected.warnings.map((warning) => <div className="riskNotice" key={warning}>{warning}</div>)}
                  {!selected.evidenceRunId && <div className="evidenceEmpty"><strong>No selection score will be generated.</strong><p>Analysis will extract verbatim evidence for each approved criterion and leave disposition to a recruiter.</p></div>}
                  <div className="findingGrid">
                    {selected.findings.map((finding) => (
                      <article className="findingCard" key={finding.id}>
                        <div className="findingHeading">
                          <div><span className="criterionType">{finding.importance}</span><h3>{finding.criterionLabel}</h3></div>
                          <EvidenceBadge decision={finding.review?.overrideDecision ?? finding.decision} />
                        </div>
                        <p>{finding.rationale}</p>
                        <div className="confidenceLine"><span>Evidence confidence</span><span>{Math.round(finding.confidence * 100)}%</span></div>
                        <div className="confidenceTrack"><span style={{ width: `${Math.round(finding.confidence * 100)}%` }} /></div>
                        {finding.citations.map((citation) => <blockquote key={`${citation.segmentId}-${citation.excerpt}`}>“{citation.excerpt}”<cite>Candidate document · {citation.segmentId}</cite></blockquote>)}
                        {!finding.citations.length && <div className="noCitation">No supporting passage found. Absence remains UNCLEAR.</div>}
                        {finding.review ? (
                          <div className="reviewed"><strong>Human review: {finding.review.decision.replaceAll("_", " ")}</strong><span>{finding.review.reason}</span></div>
                        ) : (
                          <div className="reviewActions">
                            <button className="button primary" disabled={busy} onClick={() => void review(finding, "CONFIRMED")}>Confirm evidence</button>
                            <button className="button" disabled={busy} onClick={() => void review(finding, "NEEDS_MORE_INFO")}>Need more information</button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>

                  {selected.interviewPlan && (
                    <section className="interviewKit" aria-labelledby="interview-kit-title">
                      <div className="panelHeader">
                        <div>
                          <span className="eyebrow">Interview copilot proposal</span>
                          <h3 id="interview-kit-title">{selected.interviewPlan.kit.title}</h3>
                          <p>One approved, job-related scorecard for every interviewer.</p>
                        </div>
                        <div className="heroActions">
                          <span className={`stagePill ${selected.interviewPlan.state.toLowerCase()}`}>{selected.interviewPlan.state}</span>
                          {selected.interviewPlan.state === "DRAFT" && (
                            <button className="button primary" disabled={busy} onClick={() => void approveInterviewKit(selected)}>
                              Approve interview kit
                            </button>
                          )}
                        </div>
                      </div>
                      <ul className="interviewInstructions">
                        {selected.interviewPlan.kit.instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}
                      </ul>
                      <div className="interviewQuestions">
                        {selected.interviewPlan.kit.questions.map((question, index) => (
                          <article key={question.id}>
                            <div>
                              <span className="criterionType">QUESTION {index + 1} · {question.importance}</span>
                              <h4>{question.criterionLabel}</h4>
                            </div>
                            <EvidenceBadge decision={question.evidenceAnchor} />
                            <p>{question.question}</p>
                            <details>
                              <summary>View anchored scorecard</summary>
                              <ol>{question.scorecard.map((anchor) => <li key={anchor}>{anchor}</li>)}</ol>
                            </details>
                          </article>
                        ))}
                      </div>
                    </section>
                  )}

                  {showHandoff && (
                    <form className="handoffForm" onSubmit={(event) => void proposeHandoff(event)}>
                      <div className="panelHeader formWide"><div><h3>Onboarding handoff preview</h3><p>Creates nothing until an authorized reviewer approves the proposal.</p></div></div>
                      <div className="field"><label htmlFor="handoff-first">First name</label><input id="handoff-first" name="firstName" required defaultValue={selected.candidateName.split(" ")[0] ?? ""} /></div>
                      <div className="field"><label htmlFor="handoff-last">Last name</label><input id="handoff-last" name="lastName" required defaultValue={selected.candidateName.split(" ").slice(1).join(" ")} /></div>
                      <div className="field"><label htmlFor="handoff-email">Personal email</label><input id="handoff-email" name="personalEmail" type="email" /></div>
                      <div className="field"><label htmlFor="handoff-position">Position</label><input id="handoff-position" name="position" required defaultValue={selected.requisitionTitle} /></div>
                      <div className="field"><label htmlFor="handoff-date">Start date</label><input id="handoff-date" name="startDate" type="date" required /></div>
                      <div className="field"><label htmlFor="handoff-department">Department</label><select id="handoff-department" name="departmentId" required>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
                      <div className="field"><label htmlFor="handoff-location">Location</label><select id="handoff-location" name="locationId" required>{locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
                      <div className="field"><label htmlFor="handoff-template">Onboarding playbook</label><select id="handoff-template" name="templateVersionId" required>{templates.map((item) => <option key={item.id} value={item.id}>{item.name} v{item.version}</option>)}</select></div>
                      <input type="hidden" name="employmentType" value="Full-time" />
                      <input type="hidden" name="workArrangement" value="On-site" />
                      <div className="formActions formWide"><button type="button" className="button" onClick={() => setShowHandoff(false)}>Cancel</button><button className="button primary" disabled={busy}>Submit for approval</button></div>
                    </form>
                  )}
                </>
              ) : <div className="empty">Select an application to inspect evidence.</div>}
            </section>
          </div>

          <div className="recruitingLowerGrid">
            <section className="panel">
              <div className="panelHeader"><div><h2>Human approval inbox</h2><p>Consequential transitions stop here.</p></div><span className="approvalCount">{snapshot.approvals.length}</span></div>
              {snapshot.approvals.map((approval) => (
                <div className="approvalRow" key={approval.id}>
                  <div><strong>{approval.candidateName}</strong><span>{approval.requisitionTitle} · {approval.type.replaceAll("_", " ")}</span></div>
                  <div className="reviewActions"><button className="button" disabled={busy} onClick={() => void decideApproval(approval, "REJECT")}>Reject</button><button className="button primary" disabled={busy} onClick={() => void decideApproval(approval, "APPROVE")}>Approve and launch</button></div>
                </div>
              ))}
              {!snapshot.approvals.length && <div className="empty">No consequential recruiting actions await approval.</div>}
            </section>
            <section className="panel">
              <div className="panelHeader"><div><h2>Integration health</h2><p>ATS systems remain the source of record.</p></div></div>
              {snapshot.connections.map((connection) => (
                <div className="integrationRow" key={connection.id}>
                  <span className="integrationMark">{connection.provider.slice(0, 2)}</span>
                  <div><strong>{connection.name}</strong><span>{connection.provider.replaceAll("_", " ")}</span></div>
                  <span className={`stagePill ${connection.state.toLowerCase()}`}>{connection.state}</span>
                  <button className="button integrationTest" disabled={busy} onClick={() => void testConnection(connection)}>Test</button>
                </div>
              ))}
              <div className="integrationActions">
                <button className="button" disabled={busy} onClick={() => void createConnection("GENERIC_WEBHOOK")}>Secure webhook</button>
                <button className="button" disabled={busy} onClick={() => void createConnection("GREENHOUSE")}>Greenhouse</button>
                <button className="button" disabled={busy} onClick={() => void createConnection("LEVER")}>Lever</button>
              </div>
              <p className="integrationNote">Indeed and LinkedIn remain unavailable until partner approval is recorded.</p>
            </section>
            <section className="panel governancePanel">
              <div className="panelHeader"><div><h2>Governance signal</h2><p>Process controls, not a substitute for a bias audit.</p></div><button className="button" disabled={busy} onClick={() => void downloadGovernanceReport()}>Download report</button></div>
              <div className="governanceMetrics">
                <div><strong>{snapshot.governance.reviewCoverage}%</strong><span>human review coverage</span></div>
                <div><strong>{snapshot.governance.overrideRate}%</strong><span>reviewer override rate</span></div>
                <div><strong>{snapshot.governance.unclearRequired}</strong><span>required criteria unclear</span></div>
                <div><strong>{snapshot.governance.automatedDispositions}</strong><span>AI dispositions</span></div>
              </div>
              <div className="governanceGuardrail">Protected-class analysis remains disabled until collection, consent, methodology, sample-size, and legal-review requirements are approved.</div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
