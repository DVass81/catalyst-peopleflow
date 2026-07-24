"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { AutomationAdmin, KnowledgeAdmin } from "./intelligence-admin";
import { RecruitingCommandCenter } from "./recruiting-command-center";

type View = "Dashboard" | "Recruiting" | "People" | "Tasks" | "Templates" | "Knowledge" | "Automation" | "Audit";
type Task = { id: string; title: string; stage: string; ownerRole: string; dueDate: string; state: string; blocking: boolean; required: boolean; version: number; employeeName: string };
type Employee = { id: string; name: string; initials: string; position: string; department: string; location: string; startDate: string; workflowId: string | null; readiness: number; designation: string; remaining: number; blockers: number; hasInvitationEmail: boolean; portalStatus: string | null };
type Template = { id: string; name: string; version: number; tasks: number };
type Audit = { id: string; eventType: string; actor: string; entityType: string; occurredAt: string };
type Snapshot = {
  tenant: { name: string };
  employees: Employee[];
  tasks: Task[];
  templates: Template[];
  departments: { id: string; name: string }[];
  locations: { id: string; name: string }[];
  audit: Audit[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await response.json()) as { data?: T; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "The request could not be completed.");
  return body.data as T;
}

function Stat({ label, value, detail, tone = "" }: { label: string; value: string | number; detail: string; tone?: string }) {
  return <div className={`metric ${tone}`}><div className="metricLabel">{label}</div><div className="metricValue">{value}</div><div className="metricDetail">{detail}</div></div>;
}

function Badge({ state }: { state: string }) {
  return <span className={`badge ${state.toLowerCase()}`}>{state.replaceAll("_", " ")}</span>;
}

export function Workspace() {
  const [view, setView] = useState<View>("Dashboard");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await request<Snapshot>("/api/v1/workspace");
      setSnapshot(data);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load the workspace.");
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const mutate = async (operation: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try { await operation(); await refresh(); } catch (caught) { setError(caught instanceof Error ? caught.message : "Action failed."); } finally { setBusy(false); }
  };

  const activeBlockers = snapshot?.employees.reduce((total, employee) => total + employee.blockers, 0) ?? 0;
  const averageReadiness = snapshot?.employees.length ? Math.round(snapshot.employees.reduce((total, employee) => total + employee.readiness, 0) / snapshot.employees.length) : 0;
  const overdue = snapshot?.tasks.filter((task) => task.state !== "COMPLETED" && new Date(task.dueDate) < new Date()).length ?? 0;

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <Image className="brandMark" src="/brand/catalyst-innovations-mark.svg" alt="" width={42} height={42} priority />
          <span className="brandWordmark"><strong>Catalyst</strong><small>Innovations</small></span>
        </div>
        <div className="pilotLabel">PEOPLEFLOW</div>
        <nav className="nav">{(["Dashboard", "Recruiting", "People", "Tasks", "Templates", "Knowledge", "Automation", "Audit"] as View[]).map((item) => <button key={item} className={view === item ? "active" : ""} onClick={() => setView(item)}>{item}</button>)}</nav>
        <div className="profile">{snapshot?.tenant.name ?? "Organization workspace"}<strong>HR Administrator</strong></div>
      </aside>
      <main className="main">
        <div className="safety"><strong>Development vertical slice.</strong> Do not use real employee data until Clerk, PostgreSQL RLS, production secrets, retention policy, and legal review are configured.</div>
        <header className="topbar"><div className="org">{snapshot?.tenant.name ?? "CATALYST PEOPLEFLOW"}</div><div className="topActions"><a className="button" href="/employee">Employee portal</a><button className="button" onClick={() => void refresh()} disabled={busy}>Refresh</button><button className="button primary" onClick={() => { setView("People"); setShowEmployeeForm(true); }}>Add employee</button></div></header>
        {error && <div className="alert" role="alert"><strong>Workspace unavailable</strong><br />{error}<br /><span className="small">Configure Clerk and PostgreSQL, or enable the development-only synthetic identity described in the setup guide.</span></div>}
        {!snapshot && !error && <div className="empty">Loading the organization workspace…</div>}
        {snapshot && view === "Dashboard" && <Dashboard snapshot={snapshot} average={averageReadiness} blockers={activeBlockers} overdue={overdue} />}
        {snapshot && view === "Recruiting" && <RecruitingCommandCenter departments={snapshot.departments} locations={snapshot.locations} templates={snapshot.templates} />}
        {snapshot && view === "People" && <People snapshot={snapshot} showForm={showEmployeeForm} setShowForm={setShowEmployeeForm} busy={busy} mutate={mutate} />}
        {snapshot && view === "Tasks" && <Tasks tasks={snapshot.tasks} busy={busy} mutate={mutate} />}
        {snapshot && view === "Templates" && <Templates templates={snapshot.templates} />}
        {snapshot && view === "Knowledge" && <KnowledgeAdmin />}
        {snapshot && view === "Automation" && <AutomationAdmin />}
        {snapshot && view === "Audit" && <AuditTrail events={snapshot.audit} />}
      </main>
      <nav className="mobileNav" aria-label="Mobile navigation">{(["Dashboard", "Recruiting", "People", "Tasks"] as View[]).map((item) => <button key={item} className={view === item ? "active" : ""} onClick={() => setView(item)}>{item}</button>)}</nav>
    </div>
  );
}

function Dashboard({ snapshot, average, blockers, overdue }: { snapshot: Snapshot; average: number; blockers: number; overdue: number }) {
  return <>
    <div className="eyebrow">Operations overview</div><h1>Day One command center</h1><p className="lead">See what is ready, what is blocked, and where your teams need help before each employee arrives.</p>
    <div className="metrics"><Stat label="Starting soon" value={snapshot.employees.length} detail="Active onboarding employees" /><Stat label="Average readiness" value={`${average}%`} detail="Required applicable tasks" /><Stat label="Active blockers" value={blockers} detail="Must clear before Day One" tone="danger" /><Stat label="Overdue work" value={overdue} detail="Needs owner attention" tone="risk" /></div>
    <div className="contentGrid"><section className="panel"><div className="panelHeader"><div><h2>Upcoming starts</h2><p>Transparent readiness based on required work.</p></div></div>{snapshot.employees.map((employee) => <EmployeeRow key={employee.id} employee={employee} />)}</section><aside className="panel"><div className="panelHeader"><div><h2>Readiness risks</h2><p>Blocking work by employee.</p></div></div>{snapshot.employees.filter((employee) => employee.blockers > 0).map((employee) => <div className="alert" key={employee.id}><strong>{employee.name}</strong><br />{employee.blockers} blocking item{employee.blockers === 1 ? "" : "s"} remain.</div>)}{blockers === 0 && <div className="empty">No active Day One blockers.</div>}</aside></div>
  </>;
}

function EmployeeRow({ employee }: { employee: Employee }) {
  return <div className="employeeRow"><div className="person"><span className="avatar">{employee.initials}</span><div><strong>{employee.name}</strong><span className="small">{employee.position} · {employee.location}</span></div></div><div><span className="small">Starts</span><br /><strong>{new Date(employee.startDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</strong></div><div><strong>{employee.readiness}%</strong><div className="progress"><span style={{ width: `${employee.readiness}%` }} /></div><span className="small">{employee.remaining} required remaining</span></div><Badge state={employee.designation} /></div>;
}

function People({ snapshot, showForm, setShowForm, busy, mutate }: { snapshot: Snapshot; showForm: boolean; setShowForm: (value: boolean) => void; busy: boolean; mutate: (operation: () => Promise<unknown>) => Promise<void> }) {
  const [message, setMessage] = useState("");
  const defaultDepartment = snapshot.departments[0]?.id ?? "";
  const defaultLocation = snapshot.locations[0]?.id ?? "";
  const createEmployee = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await mutate(async () => request("/api/v1/employees", { method: "POST", body: JSON.stringify(Object.fromEntries(form)) }));
    setShowForm(false); setMessage("Employee created. Select a published workflow to launch onboarding.");
  };
  const launch = async (employeeId: string, templateVersionId: string) => mutate(() => request("/api/v1/workflow-instances", { method: "POST", headers: { "Idempotency-Key": `launch-${employeeId}-${templateVersionId}` }, body: JSON.stringify({ employeeId, templateVersionId }) }));
  const invite = async (employeeId: string) => mutate(() => request(`/api/v1/employees/${employeeId}/portal-invitation`, { method: "POST" }));
  return <><div className="eyebrow">People operations</div><h1>Onboarding people</h1><p className="lead">Create employees, launch approved playbooks, and make Day One risk visible.</p>{message && <div className="success">{message}</div>}
    {showForm && <form className="panel formGrid" onSubmit={(event) => void createEmployee(event)}><div className="field"><label htmlFor="firstName">First name</label><input id="firstName" name="firstName" required maxLength={80} /></div><div className="field"><label htmlFor="lastName">Last name</label><input id="lastName" name="lastName" required maxLength={80} /></div><div className="field"><label htmlFor="personalEmail">Invitation email</label><input id="personalEmail" name="personalEmail" type="email" maxLength={320} /></div><div className="field"><label htmlFor="position">Position</label><input id="position" name="position" required maxLength={120} /></div><div className="field"><label htmlFor="startDate">Start date</label><input id="startDate" name="startDate" required type="date" /></div><div className="field"><label htmlFor="departmentId">Department</label><select id="departmentId" name="departmentId" defaultValue={defaultDepartment}>{snapshot.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><div className="field"><label htmlFor="locationId">Location</label><select id="locationId" name="locationId" defaultValue={defaultLocation}>{snapshot.locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><div className="field"><label htmlFor="employmentType">Employment type</label><select id="employmentType" name="employmentType"><option>Full-time</option><option>Part-time</option><option>Contractor</option></select></div><div className="field"><label htmlFor="workArrangement">Work arrangement</label><select id="workArrangement" name="workArrangement"><option>On-site</option><option>Hybrid</option><option>Remote</option></select></div><div className="formActions"><button type="button" className="button" onClick={() => setShowForm(false)}>Cancel</button><button className="button primary" disabled={busy}>Create employee</button></div></form>}
    <section className="panel"><div className="panelHeader"><div><h2>Active onboarding</h2><p>{snapshot.employees.length} employees</p></div><button className="button" onClick={() => setShowForm(true)}>New employee</button></div>{snapshot.employees.map((employee) => <div key={employee.id}><EmployeeRow employee={employee} /><div className="filters">{!employee.workflowId && <><select aria-label={`Template for ${employee.name}`} id={`template-${employee.id}`}>{snapshot.templates.map((template) => <option key={template.id} value={template.id}>{template.name} v{template.version}</option>)}</select><button className="button primary" disabled={busy || !snapshot.templates.length} onClick={() => { const select = document.querySelector<HTMLSelectElement>(`#template-${employee.id}`); if (select) void launch(employee.id, select.value); }}>Launch workflow</button></>}{employee.portalStatus ? <span className={`badge ${employee.portalStatus.toLowerCase()}`}>Portal {employee.portalStatus}</span> : <button className="button" disabled={busy || !employee.hasInvitationEmail} title={employee.hasInvitationEmail ? "Invite employee to the secure portal" : "Add an invitation email first"} onClick={() => void invite(employee.id)}>Invite to portal</button>}</div></div>)}</section></>;
}

function Tasks({ tasks, busy, mutate }: { tasks: Task[]; busy: boolean; mutate: (operation: () => Promise<unknown>) => Promise<void> }) {
  const [owner, setOwner] = useState("All teams");
  const owners = useMemo(() => ["All teams", ...new Set(tasks.map((task) => task.ownerRole))], [tasks]);
  const visible = owner === "All teams" ? tasks : tasks.filter((task) => task.ownerRole === owner);
  const complete = (task: Task) => mutate(() => request(`/api/v1/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ action: "complete", expectedVersion: task.version }) }));
  return <><div className="eyebrow">Department queue</div><h1>Owned work</h1><p className="lead">Complete actionable tasks and update employee readiness immediately.</p><div className="filters"><select aria-label="Filter task owner" value={owner} onChange={(event) => setOwner(event.target.value)}>{owners.map((value) => <option key={value}>{value}</option>)}</select></div><section className="panel">{visible.map((task) => <div className="task" key={task.id}><div><h3>{task.title} <Badge state={task.state} /></h3><span className="small">{task.employeeName} · {task.stage} · {task.ownerRole} · Due {new Date(task.dueDate).toLocaleDateString("en-US", { timeZone: "UTC" })}{task.blocking ? " · Day One blocker" : ""}</span></div><button className="button primary" disabled={busy || !["READY", "IN_PROGRESS", "PENDING_APPROVAL"].includes(task.state)} onClick={() => void complete(task)}>Complete</button></div>)}{visible.length === 0 && <div className="empty">This queue is clear.</div>}</section></>;
}

function Templates({ templates }: { templates: Template[] }) {
  return <><div className="eyebrow">Workflow library</div><h1>Published templates</h1><p className="lead">Immutable playbook versions keep every launch consistent and auditable.</p><section className="panel">{templates.map((template) => <div className="task" key={template.id}><div><h3>{template.name}</h3><span className="small">Published version {template.version} · {template.tasks} task definitions</span></div><Badge state="PUBLISHED" /></div>)}</section></>;
}

function AuditTrail({ events }: { events: Audit[] }) {
  return <><div className="eyebrow">Compliance record</div><h1>Audit trail</h1><p className="lead">Meaningful actions remain attributable, tenant-scoped, and append-only.</p><section className="panel">{events.map((event) => <div className="auditEvent" key={event.id}><span className="small">{new Date(event.occurredAt).toLocaleString()}</span><strong>{event.actor}</strong><span>{event.eventType} · {event.entityType}</span></div>)}{events.length === 0 && <div className="empty">Meaningful activity will appear here.</div>}</section></>;
}
