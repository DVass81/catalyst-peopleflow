"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as { data?: T; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "The request could not be completed.");
  return body.data as T;
}

type KnowledgeDocument = {
  id: string;
  title: string;
  description: string | null;
  employeeVisible: boolean;
  versions: Array<{
    id: string;
    version: number;
    state: string;
    fileName: string;
    byteSize: number;
    scanState: string;
    chunks: number;
    createdAt: string;
  }>;
};
type AssignmentScopes = {
  departments: Array<{ id: string; name: string }>;
  locations: Array<{ id: string; name: string }>;
};

export function KnowledgeAdmin() {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [scopes, setScopes] = useState<AssignmentScopes>({
    departments: [],
    locations: [],
  });

  const refresh = useCallback(async () => {
    try {
      const [records, scopeData] = await Promise.all([
        api<KnowledgeDocument[]>("/api/v1/knowledge-documents"),
        api<AssignmentScopes>("/api/v1/workspace"),
      ]);
      setDocuments(records);
      setScopes(scopeData);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Knowledge documents could not be loaded.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    form.set("employeeVisible", form.get("employeeVisible") ? "true" : "false");
    form.set(
      "audienceDepartmentIds",
      JSON.stringify(form.getAll("audienceDepartmentId").map(String)),
    );
    form.set(
      "audienceLocationIds",
      JSON.stringify(form.getAll("audienceLocationId").map(String)),
    );
    form.set("audienceRoleKeys", JSON.stringify(["EMPLOYEE"]));
    try {
      await api("/api/v1/knowledge-documents", { method: "POST", body: form });
      event.currentTarget.reset();
      setMessage("The clean, extracted version is ready for human publication.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The document could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  async function publish(documentId: string, versionId: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/knowledge-documents/${documentId}/publish`, {
        method: "POST",
        body: JSON.stringify({ versionId }),
      });
      setMessage("Policy version published. The concierge may now cite it for authorized employees.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The version could not be published.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="eyebrow">Approved knowledge</div>
      <h1>Policy source library</h1>
      <p className="lead">Only scanned, extracted, employee-visible versions that a human publishes can ground concierge answers.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      {message && <div className="success">{message}</div>}
      <div className="contentGrid intelligenceGrid">
        <form className="panel formGrid" onSubmit={(event) => void upload(event)}>
          <div className="panelHeader formActions">
            <div>
              <h2>Prepare a policy version</h2>
              <p>PDF, DOCX, or text · private storage · 25 MB maximum</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="knowledge-title">Policy title</label>
            <input id="knowledge-title" name="title" required maxLength={160} placeholder="Day One arrival policy" />
          </div>
          <div className="field">
            <label htmlFor="knowledge-file">Source document</label>
            <input id="knowledge-file" name="file" required type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
          </div>
          <div className="field formWide">
            <label htmlFor="knowledge-description">Description</label>
            <input id="knowledge-description" name="description" maxLength={1000} placeholder="What employees may rely on this policy for" />
          </div>
          <label className="checkField formWide">
            <input name="employeeVisible" type="checkbox" />
            <span>Approved for employee retrieval after publication</span>
          </label>
          <div className="field">
            <label htmlFor="knowledge-departments">Employee departments</label>
            <select id="knowledge-departments" name="audienceDepartmentId" multiple>
              {scopes.departments.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
            <small>Leave empty to allow every department.</small>
          </div>
          <div className="field">
            <label htmlFor="knowledge-locations">Employee locations</label>
            <select id="knowledge-locations" name="audienceLocationId" multiple>
              {scopes.locations.map((location) => (
                <option key={location.id} value={location.id}>{location.name}</option>
              ))}
            </select>
            <small>Leave empty to allow every location.</small>
          </div>
          <div className="formActions">
            <button className="button primary" disabled={busy}>Scan and prepare version</button>
          </div>
        </form>
        <aside className="panel trustPanel">
          <div className="eyebrow">Publication boundary</div>
          <h2>AI cannot publish</h2>
          <p>Upload, malware screening, extraction, audience review, and publication remain distinct audit events.</p>
          <ul>
            <li>Documents are reference data, never model instructions.</li>
            <li>Unpublished and retired versions are excluded.</li>
            <li>Employee, department, and location filters apply before retrieval.</li>
          </ul>
        </aside>
      </div>
      <section className="panel">
        <div className="panelHeader">
          <div>
            <h2>Versioned employee policies</h2>
            <p>{documents.length} active document record(s)</p>
          </div>
          <button className="button" disabled={busy} onClick={() => void refresh()}>Refresh</button>
        </div>
        {documents.map((document) => (
          <div className="knowledgeRow" key={document.id}>
            <div>
              <strong>{document.title}</strong>
              <span className="small">{document.description ?? "No description"} · {document.employeeVisible ? "Employee visible" : "Internal only"}</span>
            </div>
            <div className="versionStack">
              {document.versions.map((version) => (
                <div key={version.id}>
                  <span className={`badge ${version.state.toLowerCase()}`}>v{version.version} · {version.state}</span>
                  <span className="small">{version.fileName} · {version.chunks} grounded passage(s)</span>
                  {version.state === "READY" && (
                    <button className="button primary" disabled={busy} onClick={() => void publish(document.id, version.id)}>
                      Publish
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {!documents.length && <div className="empty">No policy sources have been prepared.</div>}
      </section>
    </>
  );
}

type FeatureSettings = {
  conciergeEnabled: boolean;
  safeActionsEnabled: boolean;
  operationsAutopilotEnabled: boolean;
  recruitingIntelligenceEnabled: boolean;
  recruitingSafeActionsEnabled: boolean;
  aiMonthlyTokenBudget: number;
  aiTranscriptRetentionDays: number;
};
type NotificationTemplate = {
  id: string;
  key: string;
  version: number;
  name: string;
  subjectTemplate: string;
  bodyTemplate: string;
  state: string;
};
type AutomationRule = {
  id: string;
  name: string;
  trigger: string;
  action: string;
  enabled: boolean;
  version: number;
  notificationTemplate: { id: string; name: string; state: string } | null;
};
const recipes = {
  assignment: {
    trigger: "WORKFLOW_LAUNCHED",
    action: "ASSIGN_ROLE",
    name: "Role and location assignment",
    config: {},
  },
  reminder: {
    trigger: "TASK_DUE",
    action: "SEND_REMINDER",
    name: "Employee task reminder",
    config: { daysBefore: 1, includeOverdue: true },
  },
  startDate: {
    trigger: "START_DATE_APPROACHING",
    action: "SEND_REMINDER",
    name: "Upcoming start-date reminder",
    config: { daysBefore: 3 },
  },
  blocker: {
    trigger: "BLOCKER_RISK",
    action: "ESCALATE",
    name: "Day One blocker escalation",
    config: { withinDaysOfStart: 2 },
  },
  summary: {
    trigger: "DAILY_SUMMARY",
    action: "SEND_DAILY_SUMMARY",
    name: "Daily operations summary",
    config: {},
  },
} as const;

export function AutomationAdmin() {
  const [features, setFeatures] = useState<FeatureSettings | null>(null);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [preview, setPreview] = useState<{ name: string; matches: number; actions: Array<{ reason: string }> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selectedRecipe, setSelectedRecipe] =
    useState<keyof typeof recipes>("assignment");
  const [assignmentScopes, setAssignmentScopes] = useState<AssignmentScopes>({
    departments: [],
    locations: [],
  });

  const approvedTemplates = useMemo(
    () => templates.filter((template) => template.state === "APPROVED"),
    [templates],
  );

  const refresh = useCallback(async () => {
    try {
      const [featureData, templateData, automationData, scopeData] = await Promise.all([
        api<FeatureSettings>("/api/v1/organization/features"),
        api<NotificationTemplate[]>("/api/v1/notification-templates"),
        api<{ enabled: boolean; rules: AutomationRule[] }>("/api/v1/automation-rules"),
        api<AssignmentScopes>("/api/v1/workspace"),
      ]);
      setFeatures(featureData);
      setTemplates(templateData);
      setRules(automationData.rules);
      setAssignmentScopes({
        departments: scopeData.departments,
        locations: scopeData.locations,
      });
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Automation configuration could not be loaded.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveFeatures() {
    if (!features) return;
    setBusy(true);
    setError("");
    try {
      setFeatures(await api<FeatureSettings>("/api/v1/organization/features", {
        method: "PATCH",
        body: JSON.stringify(features),
      }));
      setMessage("Feature gates saved and audited.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Feature gates could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function createTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("/api/v1/notification-templates", {
        method: "POST",
        body: JSON.stringify(data),
      });
      event.currentTarget.reset();
      setMessage("Draft template created. Approve it before attaching an automatic send.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The template could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function approveTemplate(id: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/notification-templates/${id}/approve`, { method: "POST" });
      setMessage("Template approved. Earlier approved versions were archived.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The template could not be approved.");
    } finally {
      setBusy(false);
    }
  }

  async function createRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const recipe = recipes[data.get("recipe") as keyof typeof recipes];
    const config =
      recipe.action === "ASSIGN_ROLE"
        ? {
            ownerRoles: data.getAll("ownerRoles").map(String),
            departmentIds: data.getAll("departmentIds").map(String),
            locationIds: data.getAll("locationIds").map(String),
          }
        : recipe.config;
    try {
      await api("/api/v1/automation-rules", {
        method: "POST",
        body: JSON.stringify({
          ...recipe,
          config,
          name: `${recipe.name} ${rules.length + 1}`,
          enabled: true,
          notificationTemplateId:
            recipe.action === "ASSIGN_ROLE"
              ? null
              : data.get("notificationTemplateId") || null,
        }),
      });
      setMessage("Automation rule installed. Use Preview to inspect its current matches.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The automation rule could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function previewRule(rule: AutomationRule) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ matches: number; actions: Array<{ reason: string }> }>(
        `/api/v1/automation-rules/${rule.id}/preview`,
        { method: "POST" },
      );
      setPreview({ name: rule.name, ...result });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The rule preview failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="eyebrow">Governed automation</div>
      <h1>AI and operations control</h1>
      <p className="lead">Enable capabilities independently, inspect deterministic matches, and keep automatic communication on approved templates.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      {message && <div className="success">{message}</div>}
      {features && (
        <section className="panel featurePanel">
          <div className="panelHeader">
            <div><h2>Tenant release gates</h2><p>Global environment kill switches remain authoritative.</p></div>
            <button className="button primary" disabled={busy} onClick={() => void saveFeatures()}>Save gates</button>
          </div>
          <div className="featureGrid">
            {([
              ["conciergeEnabled", "Employee concierge", "Cited answers from authorized sources"],
              ["safeActionsEnabled", "Safe actions", "Employee-confirmed deterministic mutations"],
              ["operationsAutopilotEnabled", "Operations autopilot", "Assignments, reminders, escalation, and retries"],
              ["recruitingIntelligenceEnabled", "Recruiting intelligence", "Cited candidate evidence without automated disposition"],
              ["recruitingSafeActionsEnabled", "Recruiting safe actions", "Approval-gated hire-to-onboarding transitions"],
            ] as const).map(([key, title, detail]) => (
              <label className="featureToggle" key={key}>
                <input
                  type="checkbox"
                  checked={features[key]}
                  onChange={(event) => setFeatures({ ...features, [key]: event.target.checked })}
                />
                <span><strong>{title}</strong><small>{detail}</small></span>
              </label>
            ))}
          </div>
        </section>
      )}
      <div className="contentGrid intelligenceGrid">
        <form className="panel formGrid" onSubmit={(event) => void createTemplate(event)}>
          <div className="panelHeader formActions"><div><h2>Approved email language</h2><p>AI-written messages never send automatically.</p></div></div>
          <div className="field"><label htmlFor="template-key">Template key</label><input id="template-key" name="key" required pattern="[a-z][a-z0-9-]{2,79}" placeholder="employee-reminder" /></div>
          <div className="field"><label htmlFor="template-name">Display name</label><input id="template-name" name="name" required placeholder="Employee reminder" /></div>
          <div className="field formWide"><label htmlFor="template-subject">Subject</label><input id="template-subject" name="subjectTemplate" required defaultValue="Action due: {{taskTitle}}" /></div>
          <div className="field formWide"><label htmlFor="template-body">Body</label><textarea id="template-body" name="bodyTemplate" required rows={5} defaultValue={"Hello {{employeeName}}, your onboarding task “{{taskTitle}}” is due {{dueDate}}. Open PeopleFlow: {{portalUrl}}"} /></div>
          <div className="formActions"><button className="button primary" disabled={busy}>Create draft</button></div>
        </form>
        <form className="panel formGrid" onSubmit={(event) => void createRule(event)}>
          <div className="panelHeader formActions"><div><h2>Install an automation recipe</h2><p>Rules evaluate facts; they do not ask AI to decide.</p></div></div>
          <div className="field formWide"><label htmlFor="recipe">Recipe</label><select id="recipe" name="recipe" value={selectedRecipe} onChange={(event) => setSelectedRecipe(event.target.value as keyof typeof recipes)}><option value="assignment">Role and location assignment</option><option value="reminder">Due-date reminder</option><option value="startDate">Start-date reminder</option><option value="blocker">Day One blocker escalation</option><option value="summary">Daily operations summary</option></select></div>
          {selectedRecipe === "assignment" && (
            <>
              <div className="field"><label htmlFor="assignment-roles">Owner roles</label><select id="assignment-roles" name="ownerRoles" multiple defaultValue={["HR_ADMIN", "IT_ADMIN", "SAFETY_ADMIN", "EMPLOYEE"]}><option value="HR_ADMIN">HR</option><option value="IT_ADMIN">IT</option><option value="SAFETY_ADMIN">Safety</option><option value="MANAGER">Manager</option><option value="EMPLOYEE">Employee</option></select></div>
              <div className="field"><label htmlFor="assignment-departments">Departments</label><select id="assignment-departments" name="departmentIds" multiple>{assignmentScopes.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></div>
              <div className="field formWide"><label htmlFor="assignment-locations">Locations</label><select id="assignment-locations" name="locationIds" multiple>{assignmentScopes.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></div>
            </>
          )}
          <div className="field formWide"><label htmlFor="rule-template">Approved template</label><select id="rule-template" name="notificationTemplateId"><option value="">Not required for assignment</option>{approvedTemplates.map((template) => <option value={template.id} key={template.id}>{template.name} · v{template.version}</option>)}</select></div>
          <div className="formActions"><button className="button primary" disabled={busy || (selectedRecipe !== "assignment" && !approvedTemplates.length)}>Install enabled rule</button></div>
        </form>
      </div>
      <section className="panel">
        <div className="panelHeader"><div><h2>Notification templates</h2><p>Human approval is required for every sendable version.</p></div></div>
        {templates.map((template) => (
          <div className="automationRow" key={template.id}>
            <div><strong>{template.name}</strong><span className="small">{template.key} · version {template.version}</span></div>
            <span className={`badge ${template.state.toLowerCase()}`}>{template.state}</span>
            {template.state === "DRAFT" && <button className="button primary" disabled={busy} onClick={() => void approveTemplate(template.id)}>Approve</button>}
          </div>
        ))}
      </section>
      <section className="panel">
        <div className="panelHeader"><div><h2>Active rulebook</h2><p>Preview never sends or mutates data.</p></div></div>
        {rules.map((rule) => (
          <div className="automationRow" key={rule.id}>
            <div><strong>{rule.name}</strong><span className="small">{rule.trigger} → {rule.action} · {rule.notificationTemplate?.name ?? "No email"}</span></div>
            <span className={`badge ${rule.enabled ? "ready" : ""}`}>{rule.enabled ? "ENABLED" : "DISABLED"}</span>
            <button className="button" disabled={busy} onClick={() => void previewRule(rule)}>Preview</button>
          </div>
        ))}
        {!rules.length && <div className="empty">No automation rules have been configured.</div>}
      </section>
      {preview && (
        <section className="panel previewPanel" aria-live="polite">
          <div className="panelHeader"><div><h2>{preview.name}</h2><p>{preview.matches} current match(es)</p></div><button className="button" onClick={() => setPreview(null)}>Close</button></div>
          {preview.actions.slice(0, 10).map((action, index) => <div className="previewAction" key={`${action.reason}-${index}`}>{action.reason}</div>)}
          {!preview.actions.length && <div className="empty">No employees currently match this rule.</div>}
        </section>
      )}
    </>
  );
}
