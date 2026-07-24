"""Catalyst PeopleFlow world-class synthetic product pilot."""

from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path
from typing import Any

import plotly.graph_objects as go
import streamlit as st

APP_DIR = Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from demo_domain import (
    DEMO_TODAY,
    LAUNCH_SCENARIOS,
    STAGE_ORDER,
    complete_task,
    days_to_start,
    department_workload,
    employee_by_id,
    escalate_task,
    initialize_demo,
    is_overdue,
    launch_scenario,
    readiness,
    scenario_preview,
    start_task,
    task_by_id,
    tasks_for_employee,
)


FIXTURE_PATH = APP_DIR.parent.parent / "fixtures" / "manufacturing-demo.json"
RECRUITING_FIXTURE_PATH = APP_DIR.parent.parent / "fixtures" / "recruiting-demo.json"
BRAND_MARK_PATH = APP_DIR / "assets" / "catalyst-innovations-mark.svg"
BRAND_MARK_SVG = BRAND_MARK_PATH.read_text(encoding="utf-8")
PAGES = [
    "Command center",
    "Recruiting intelligence",
    "People",
    "Task cockpit",
    "Launch center",
    "Workflow studio",
    "Trust center",
]

st.set_page_config(
    page_title="Catalyst Innovations | PeopleFlow",
    page_icon=str(BRAND_MARK_PATH),
    layout="wide",
    initial_sidebar_state="expanded",
)


@st.cache_data
def load_fixture() -> dict[str, Any]:
    with FIXTURE_PATH.open(encoding="utf-8") as fixture_file:
        return json.load(fixture_file)


@st.cache_data
def load_recruiting_fixture() -> dict[str, Any]:
    with RECRUITING_FIXTURE_PATH.open(encoding="utf-8") as fixture_file:
        return json.load(fixture_file)


def reset_demo() -> None:
    demo, audit = initialize_demo(load_fixture())
    st.session_state.demo = demo
    st.session_state.audit = audit
    st.session_state.nav_choice = "Command center"
    st.session_state.selected_employee_id = "emp-ava"
    st.session_state.selected_task_id = "t03"
    st.session_state.people_employee_selector = "Ava Martinez"
    st.session_state.action_notice = "Synthetic workspace reset."
    st.session_state.action_error = ""
    st.session_state.workflow_validation = False
    st.session_state.selected_candidate_id = "candidate-ava"
    st.session_state.recruiting_reviews = {}
    st.session_state.recruiting_handoff_previewed = False


def go_to(page: str, employee_id: str | None = None, task_id: str | None = None) -> None:
    st.session_state.nav_choice = page
    if employee_id:
        st.session_state.selected_employee_id = employee_id
        employee = employee_by_id(st.session_state.demo, employee_id)
        if employee:
            st.session_state.people_employee_selector = employee["name"]
    if task_id:
        st.session_state.selected_task_id = task_id


def handle_complete(task_id: str) -> None:
    try:
        unlocked = complete_task(
            st.session_state.demo, st.session_state.audit, task_id
        )
        message = "Task completed. Readiness recalculated."
        if unlocked:
            message += " Downstream work is now ready."
        st.session_state.action_notice = message
        st.session_state.action_error = ""
    except ValueError as exc:
        st.session_state.action_error = str(exc)


def handle_start(task_id: str) -> None:
    start_task(st.session_state.demo, st.session_state.audit, task_id)
    st.session_state.action_notice = "Task moved into progress."
    st.session_state.action_error = ""


def handle_escalate(task_id: str) -> None:
    escalate_task(st.session_state.demo, st.session_state.audit, task_id)
    st.session_state.action_notice = "Escalation recorded and routed to the owner."
    st.session_state.action_error = ""


def handle_launch(scenario_id: str) -> None:
    employee = launch_scenario(
        st.session_state.demo, st.session_state.audit, scenario_id
    )
    st.session_state.selected_employee_id = employee["id"]
    st.session_state.people_employee_selector = employee["name"]
    st.session_state.action_notice = (
        f"{employee['name']}'s onboarding launched from an immutable template version."
    )
    st.session_state.action_error = ""


def handle_evidence_review(finding_id: str, decision: str) -> None:
    st.session_state.recruiting_reviews[finding_id] = decision
    st.session_state.action_notice = (
        "Human evidence review recorded in the synthetic audit trail."
    )
    st.session_state.action_error = ""


def handle_handoff_preview() -> None:
    st.session_state.recruiting_handoff_previewed = True
    st.session_state.action_notice = (
        "Onboarding handoff preview created. No employee or workflow was launched."
    )


if "demo" not in st.session_state:
    reset_demo()

st.markdown(
    """
<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap');

:root {
  --ink: #111a28;
  --muted: #637083;
  --subtle: #8490a1;
  --paper: #f2f5f9;
  --surface: #ffffff;
  --surface-2: #eaf0f6;
  --line: #d8e0ea;
  --night: #090e18;
  --navy: #111c2e;
  --brand: #235f9f;
  --brand-2: #3a87ca;
  --green: #235f9f;
  --mint: #e6f0fa;
  --success: #197655;
  --success-bg: #e2f3eb;
  --amber: #b56a13;
  --amber-bg: #fff3df;
  --red: #a83d4d;
  --red-bg: #fcebed;
  --blue: #235f9f;
  --shadow: 0 18px 50px rgba(17, 37, 64, .085);
}

html, body, [class*="css"] { font-family: 'DM Sans', sans-serif; }
.stApp {
  background:
    radial-gradient(circle at 88% -8%, rgba(58, 135, 202, .18), transparent 28rem),
    linear-gradient(180deg, #f8fafc 0%, var(--paper) 100%);
  color: var(--ink);
}
header[data-testid="stHeader"] { background: transparent; }
[data-testid="stToolbar"], [data-testid="stDecoration"] { display:none !important; }
#MainMenu, footer { visibility: hidden; }
.block-container { max-width: 1480px; padding: 1.25rem 2.2rem 4rem; }
h1, h2, h3, h4 { font-family: 'Manrope', sans-serif !important; letter-spacing: -.035em; color: var(--ink); }
h1 { font-size: clamp(2rem, 3.4vw, 3.25rem) !important; line-height: 1.03 !important; margin: .35rem 0 .55rem !important; }
h2 { font-size: 1.35rem !important; }
h3 { font-size: 1.03rem !important; }
p { color: var(--muted); }

[data-testid="stSidebar"] {
  background:
    radial-gradient(circle at 18% 0%, rgba(58, 135, 202, .2), transparent 17rem),
    linear-gradient(180deg, var(--navy), var(--night));
  border-right: 1px solid #263852;
  min-width: 286px;
}
[data-testid="stSidebar"] [data-testid="stSidebarContent"] { padding: 1.2rem .9rem; }
[data-testid="stSidebar"] * { color: #edf7f2 !important; }
[data-testid="stSidebar"] [role="radiogroup"] label {
  border-radius: 11px;
  padding: .45rem .55rem;
  margin: .14rem 0;
  transition: background .18s ease, transform .18s ease;
}
[data-testid="stSidebar"] [role="radiogroup"] label:hover { background: rgba(255,255,255,.07); transform: translateX(2px); }
[data-testid="stSidebar"] [role="radiogroup"] label:has(input:checked) {
  background: rgba(67, 160, 229, .17);
  box-shadow: inset 3px 0 0 #43a0e5;
}
[data-testid="stSidebar"] input[type="radio"] { accent-color:#43a0e5 !important; }
[data-testid="stSidebar"] .stButton button {
  background: rgba(255,255,255,.08);
  border: 1px solid rgba(255,255,255,.13);
  color: #f3fbf7 !important;
}
.brand-lockup { display:flex; align-items:center; gap:.72rem; padding:.3rem .35rem 1.35rem; }
.brand-mark { width:44px; height:44px; flex:0 0 auto; filter:drop-shadow(0 7px 14px rgba(0,0,0,.24)); }
.brand-mark svg { display:block; width:100%; height:100%; }
.brand-wordmark { min-width:0; }
.brand-company { color:#f7f9fc; font:700 1rem/1 'Manrope'; letter-spacing:.17em; text-transform:uppercase; white-space:nowrap; }
.brand-division { color:#b9c5d4; font-size:.56rem; font-weight:700; letter-spacing:.31em; margin-top:.28rem; text-transform:uppercase; }
.brand-product { color:#51a4e5; font-size:.57rem; font-weight:800; letter-spacing:.22em; margin-top:.5rem; text-transform:uppercase; }
.tenant-card { background:rgba(255,255,255,.055); border:1px solid rgba(255,255,255,.09); border-radius:14px; padding:.9rem; margin:.75rem .15rem; }
.tenant-label { color:#93b9dc !important; font-size:.64rem; letter-spacing:.13em; font-weight:700; }
.tenant-name { color:#f6f8fb !important; font-size:.82rem; font-weight:700; margin-top:.3rem; }
.tenant-user { color:#b8c4d2 !important; font-size:.72rem; margin-top:.45rem; }
.live-dot { display:inline-block; width:7px; height:7px; border-radius:99px; background:#43a0e5; box-shadow:0 0 0 4px rgba(67,160,229,.14); margin-right:.45rem; }

.demo-notice {
  display:flex; align-items:center; gap:.7rem; border:1px solid #ead8ae; background:#fff8e8; color:#654a18;
  border-radius:12px; padding:.7rem .9rem; font-size:.78rem; margin-bottom:1.25rem;
}
.demo-notice strong { color:#49330f; }
.notice-icon { width:24px; height:24px; display:grid; place-items:center; border-radius:7px; background:#f6e4b8; font-weight:800; flex:0 0 auto; }
.eyebrow { color:var(--green); text-transform:uppercase; letter-spacing:.16em; font-size:.68rem; font-weight:800; }
.lead { max-width:780px; color:var(--muted); font-size:1rem; line-height:1.65; margin:0 0 1.35rem; }
.page-context { display:flex; align-items:center; gap:.5rem; color:var(--muted); font-size:.75rem; margin-top:.25rem; }
.context-pill { border:1px solid var(--line); background:rgba(255,255,255,.72); border-radius:999px; padding:.3rem .6rem; color:#536173; font-weight:600; }

.hero {
  position:relative; overflow:hidden; min-height:252px; padding:1.65rem 1.75rem; border-radius:22px;
  background:linear-gradient(128deg, #0a1120 0%, #132845 58%, #21558a 100%);
  box-shadow:0 22px 58px rgba(15,39,72,.22); color:#fff; margin:.2rem 0 .8rem;
}
.hero:after { content:""; position:absolute; width:360px; height:360px; right:-100px; top:-170px; border:1px solid rgba(255,255,255,.13); border-radius:50%; box-shadow:0 0 0 55px rgba(255,255,255,.035), 0 0 0 110px rgba(255,255,255,.025); }
.hero-kicker { color:#79b6e8; font-size:.67rem; letter-spacing:.15em; font-weight:800; text-transform:uppercase; }
.hero h2 { color:#fff !important; font-size:clamp(1.65rem,2.6vw,2.5rem) !important; max-width:800px; margin:.55rem 0 .65rem; position:relative; z-index:1; }
.hero p { color:#c9d7e7; max-width:750px; line-height:1.55; position:relative; z-index:1; }
.hero-grid { display:flex; gap:1.5rem; flex-wrap:wrap; margin-top:1.15rem; position:relative; z-index:1; }
.hero-stat { padding-right:1.5rem; border-right:1px solid rgba(255,255,255,.15); }
.hero-stat:last-child { border-right:0; }
.hero-value { color:#fff; font:800 1.45rem 'Manrope'; }
.hero-label { color:#adc2d8; font-size:.7rem; }

.metric-card {
  background:rgba(255,255,255,.91); border:1px solid var(--line); border-radius:17px; padding:1.08rem 1.15rem;
  min-height:128px; box-shadow:0 10px 32px rgba(17,37,64,.05); position:relative; overflow:hidden;
}
.metric-card:after { content:""; position:absolute; width:72px; height:72px; border-radius:50%; right:-24px; top:-28px; background:#e7eef6; }
.metric-card.danger:after { background:var(--red-bg); }.metric-card.risk:after { background:var(--amber-bg); }.metric-card.good:after { background:var(--success-bg); }
.metric-label { color:var(--muted); font-size:.68rem; font-weight:800; letter-spacing:.1em; text-transform:uppercase; }
.metric-value { color:var(--ink); font:800 2rem 'Manrope'; margin:.28rem 0 .1rem; }
.metric-detail { color:var(--muted); font-size:.73rem; }
.metric-trend { color:var(--green); font-size:.7rem; font-weight:700; margin-top:.3rem; }
.metric-trend.risk { color:var(--amber); }.metric-trend.danger { color:var(--red); }

.section-card {
  background:rgba(255,255,255,.92); border:1px solid var(--line); border-radius:20px; padding:1.25rem;
  box-shadow:var(--shadow); margin:.75rem 0;
}
.section-header { display:flex; justify-content:space-between; gap:1rem; align-items:flex-start; margin-bottom:.9rem; }
.section-header h2 { margin:0 0 .18rem !important; }
.section-header p { margin:0; font-size:.78rem; }
.micro-label { color:var(--subtle); font-size:.64rem; font-weight:800; text-transform:uppercase; letter-spacing:.1em; }
.value-line { color:var(--ink); font-weight:700; }

div[data-testid="stVerticalBlockBorderWrapper"] {
  border-color:var(--line) !important; border-radius:15px !important; background:rgba(255,255,255,.85);
  box-shadow:0 6px 22px rgba(17,37,64,.04); padding:.15rem .2rem;
}
div[data-testid="stVerticalBlockBorderWrapper"]:hover { border-color:#afbed0 !important; }
.risk-title { color:var(--ink); font-weight:800; font-size:.9rem; }
.row-meta { color:var(--muted); font-size:.72rem; line-height:1.45; margin-top:.2rem; }
.avatar {
  display:inline-grid; place-items:center; width:42px; height:42px; border-radius:13px; background:#dfeaf5; color:#174f86;
  font-weight:800; margin-right:.7rem; vertical-align:middle;
}
.avatar.large { width:58px; height:58px; border-radius:17px; font-size:1.05rem; }
.status {
  display:inline-block; border-radius:999px; padding:.27rem .58rem; background:#edf1ef; color:#52625c;
  font-size:.64rem; font-weight:800; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap;
}
.status.completed,.status.ready-designation { background:var(--success-bg); color:#176047; }
.status.ready,.status.in-progress { background:var(--amber-bg); color:#8b530d; }
.status.blocked,.status.escalated { background:var(--red-bg); color:#94394a; }
.status.on-track,.status.published { background:#e8eff8; color:#315e8b; }
.status.critical { background:var(--red-bg); color:#94394a; }
.status.high { background:var(--amber-bg); color:#8b530d; }
.progress-track { height:7px; background:#e3e9f0; border-radius:99px; overflow:hidden; margin:.42rem 0 .22rem; }
.progress-fill { height:100%; border-radius:99px; background:linear-gradient(90deg,#1f5a9c,#43a0e5); }
.progress-fill.risk { background:linear-gradient(90deg,#b45d24,#d99b43); }

.recruit-hero {
  position:relative; overflow:hidden; display:flex; justify-content:space-between; gap:1.25rem; align-items:flex-end;
  padding:1.35rem 1.5rem; border-radius:20px; color:#fff; background:linear-gradient(122deg,#0b1220,#17345a 65%,#23649f);
  box-shadow:0 18px 44px rgba(15,39,72,.2); margin:.25rem 0 1rem;
}
.recruit-hero:after { content:""; position:absolute; width:230px; height:230px; right:-70px; top:-125px; border:42px solid rgba(84,165,226,.13); border-radius:50%; }
.recruit-hero strong { display:block; color:#fff; font:800 2.35rem 'Manrope'; }
.recruit-hero p { color:#cad8e7; max-width:520px; margin:.3rem 0 0; font-size:.8rem; }
.recruit-hero-stats { display:flex; gap:.6rem; position:relative; z-index:1; }
.recruit-hero-stats div { min-width:105px; padding:.72rem .8rem; border:1px solid rgba(255,255,255,.13); border-radius:12px; background:rgba(255,255,255,.065); }
.recruit-hero-stats strong { font-size:1.25rem; }
.recruit-hero-stats span { color:#b8cbe0; font-size:.63rem; }
.recruit-guardrail { border:1px solid #b7cce1; border-left:4px solid var(--brand); border-radius:11px; padding:.75rem .9rem; color:#294d72; background:#edf4fb; font-size:.74rem; margin-bottom:.9rem; }
.funnel-grid { display:grid; grid-template-columns:repeat(5,1fr); gap:.65rem; margin:.5rem 0 1.1rem; }
.funnel-card { position:relative; overflow:hidden; border:1px solid var(--line); border-radius:13px; padding:.75rem .85rem; background:rgba(255,255,255,.9); }
.funnel-card:after { content:""; position:absolute; left:0; bottom:0; height:4px; width:var(--width); background:linear-gradient(90deg,#235f9f,#69a8dc); }
.funnel-name { color:var(--subtle); font-size:.61rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
.funnel-count { color:var(--ink); font:800 1.25rem 'Manrope'; margin-top:.15rem; }
.candidate-dossier { border:1px solid var(--line); border-radius:18px; padding:1.15rem; background:linear-gradient(145deg,#fff,#f0f4f9); box-shadow:var(--shadow); }
.candidate-dossier h3 { margin:.45rem 0 .1rem !important; font-size:1.25rem !important; }
.candidate-meta { color:var(--muted); font-size:.7rem; margin-bottom:.9rem; }
.resume-panel { border:1px solid #d8e1eb; border-radius:12px; padding:.9rem; background:#fff; color:#3e4e62; font-size:.74rem; line-height:1.62; }
.resume-label { color:var(--green); font-size:.59rem; font-weight:800; letter-spacing:.09em; text-transform:uppercase; margin-bottom:.45rem; }
.evidence-card { border:1px solid #d9e2ec; border-radius:15px; padding:1rem; background:rgba(255,255,255,.94); margin-bottom:.7rem; }
.evidence-head { display:flex; align-items:flex-start; justify-content:space-between; gap:.75rem; }
.evidence-head h3 { margin:.18rem 0 0 !important; font-size:.91rem !important; }
.evidence-copy { color:#506075; font-size:.72rem; line-height:1.5; margin:.7rem 0; }
.evidence-quote { border-left:3px solid #4a8fca; border-radius:0 8px 8px 0; padding:.62rem .75rem; color:#294c70; background:#f1f6fb; font-size:.7rem; }
.evidence-empty { border-radius:8px; padding:.6rem .72rem; color:#725519; background:#fff7e6; font-size:.68rem; }
.review-chip { display:inline-block; margin-top:.65rem; border-radius:999px; padding:.35rem .6rem; color:#1f624d; background:var(--success-bg); font-size:.64rem; font-weight:800; }
.status.meets { background:var(--success-bg); color:#176047; }
.status.does-not-meet { background:var(--red-bg); color:#94394a; }
.status.unclear { background:var(--amber-bg); color:#8b530d; }
.integration-strip { display:grid; grid-template-columns:repeat(3,1fr); gap:.7rem; margin-top:.9rem; }

.dossier {
  display:grid; grid-template-columns:1.3fr .85fr; gap:1.25rem; padding:1.35rem; border:1px solid var(--line); border-radius:21px;
  background:linear-gradient(145deg,#fff 0%,#f0f4f9 100%); box-shadow:var(--shadow); margin:.55rem 0 1rem;
}
.dossier-person { display:flex; align-items:center; }
.dossier-name { color:var(--ink); font:800 1.45rem 'Manrope'; }
.dossier-role { color:var(--muted); font-size:.82rem; margin-top:.15rem; }
.dossier-facts { display:flex; gap:.65rem; flex-wrap:wrap; margin-top:.95rem; }
.fact { background:#fff; border:1px solid var(--line); border-radius:10px; padding:.52rem .65rem; min-width:112px; }
.fact strong { color:var(--ink); display:block; font-size:.78rem; margin-top:.13rem; }
.readiness-block { display:grid; grid-template-columns:112px 1fr; gap:1rem; align-items:center; }
.readiness-ring { --score:0; display:grid; place-items:center; width:108px; height:108px; border-radius:50%; background:conic-gradient(var(--brand) calc(var(--score)*1%), #dce4ed 0); position:relative; }
.readiness-ring:before { content:""; position:absolute; width:82px; height:82px; border-radius:50%; background:#f7f9fb; }
.readiness-ring strong { position:relative; color:var(--ink); font:800 1.55rem 'Manrope'; }
.readiness-copy h3 { margin:0 0 .25rem !important; }
.readiness-copy p { font-size:.76rem; line-height:1.5; margin:0; }

.stage-lane { display:grid; grid-template-columns:135px 1fr 92px; gap:1rem; align-items:center; border-top:1px solid #e8eeea; padding:.85rem 0; }
.stage-lane:first-child { border-top:0; }
.stage-name { color:var(--ink); font-weight:800; font-size:.79rem; }
.stage-tasks { color:var(--muted); font-size:.72rem; }
.stage-count { text-align:right; color:var(--green); font-size:.72rem; font-weight:800; }
.task-title { color:var(--ink); font-weight:800; font-size:.87rem; }
.task-description { color:var(--muted); font-size:.77rem; line-height:1.55; }
.dependency { border-left:3px solid #c88a36; background:#fff7e9; border-radius:8px; padding:.65rem .75rem; color:#704b16; font-size:.74rem; }
.evidence { border-left:3px solid #4a8fca; background:#eef5fb; border-radius:8px; padding:.65rem .75rem; color:#2f5278; font-size:.74rem; }
.inspector { border:1px solid #cbd7e4; background:linear-gradient(135deg,#fff,#f2f6fa); border-radius:19px; padding:1.25rem; box-shadow:var(--shadow); margin:.4rem 0 1rem; }
.inspector-title { color:var(--ink); font:800 1.2rem 'Manrope'; margin:.35rem 0; }
.inspector-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:.65rem; margin:1rem 0; }
.inspector-cell { border:1px solid var(--line); background:#fff; border-radius:10px; padding:.7rem; }
.inspector-cell strong { display:block; color:var(--ink); font-size:.75rem; margin-top:.16rem; }

.stepper { display:grid; grid-template-columns:repeat(4,1fr); gap:.6rem; margin:.4rem 0 1rem; }
.step { border:1px solid var(--line); background:#fff; border-radius:12px; padding:.7rem; color:var(--muted); font-size:.7rem; }
.step strong { display:block; color:var(--ink); margin-bottom:.15rem; }
.step.active { border-color:#78a9d4; background:#eef5fb; }
.rule-card { border:1px solid var(--line); border-radius:13px; background:#fff; padding:.85rem; min-height:115px; }
.rule-icon { display:grid; place-items:center; width:28px; height:28px; border-radius:8px; background:#e6f0fa; color:var(--brand); font-weight:800; margin-bottom:.55rem; }
.validation-row { display:flex; gap:.7rem; align-items:flex-start; border-top:1px solid #e8eeea; padding:.72rem 0; }
.validation-row:first-child { border-top:0; }
.check { display:grid; place-items:center; width:22px; height:22px; border-radius:99px; background:var(--success-bg); color:var(--success); font-size:.7rem; font-weight:800; flex:0 0 auto; }
.validation-title { color:var(--ink); font-size:.78rem; font-weight:800; }
.validation-detail { color:var(--muted); font-size:.7rem; margin-top:.12rem; }
.trust-score { background:linear-gradient(135deg,#0b1220,#17385e); border-radius:20px; padding:1.3rem; color:#fff; min-height:178px; }
.trust-score h3 { color:#fff !important; }
.trust-score p { color:#bdcde0; font-size:.77rem; }
.trust-value { color:#fff; font:800 2.4rem 'Manrope'; }
.integration { border:1px solid var(--line); border-radius:14px; background:#fff; padding:.95rem; }
.integration-name { color:var(--ink); font-weight:800; }
.integration-detail { color:var(--muted); font-size:.72rem; margin-top:.25rem; min-height:35px; }
.audit-line { display:grid; grid-template-columns:118px 145px 1fr; gap:1rem; border-top:1px solid #e8eeea; padding:.78rem 0; font-size:.74rem; }
.audit-line:first-child { border-top:0; }
.audit-time { color:var(--subtle); }.audit-actor { color:var(--ink); font-weight:800; }.audit-event { color:var(--muted); }

.stButton button {
  border-radius:10px !important; border:1px solid #b7c5d4; font-weight:700 !important; min-height:2.45rem;
  transition:transform .16s ease, box-shadow .16s ease, border-color .16s ease;
}
.stButton button:hover { transform:translateY(-1px); box-shadow:0 8px 20px rgba(17,37,64,.1); border-color:#7397bb; }
.stButton button[kind="primary"] { background:var(--brand); border-color:var(--brand); color:white; }
.stButton button[kind="primary"] p { color:#fff !important; }
.stSelectbox label, .stTextInput label, .stCheckbox label { color:var(--ink) !important; font-weight:700 !important; }
[data-baseweb="select"] > div, .stTextInput input { border-color:var(--line) !important; border-radius:10px !important; background:#fff !important; }
[data-testid="stTabs"] [role="tablist"] { gap:.35rem; }
[data-testid="stTabs"] button[role="tab"] { border-radius:10px 10px 0 0; padding:.5rem .85rem; }
.stAlert { border-radius:12px; }

@media (max-width: 900px) {
  .block-container { padding:1rem 1rem 5.5rem; }
  .dossier { grid-template-columns:1fr; }
  .inspector-grid { grid-template-columns:repeat(2,1fr); }
  .stepper { grid-template-columns:repeat(2,1fr); }
  .stage-lane { grid-template-columns:105px 1fr; }
  .stage-count { grid-column:2; text-align:left; }
  .audit-line { grid-template-columns:1fr; gap:.25rem; }
  .hero { min-height:290px; }
  .recruit-hero { display:grid; align-items:start; }
  .recruit-hero-stats { flex-wrap:wrap; }
  .funnel-grid { grid-template-columns:repeat(2,1fr); }
}
@media (max-width: 600px) {
  html, body, .stApp, [data-testid="stAppViewContainer"], [data-testid="stMain"] {
    max-width:100vw !important; overflow-x:hidden !important;
  }
  .block-container { width:100% !important; max-width:100vw !important; box-sizing:border-box !important; }
  [data-testid="stHorizontalBlock"] { flex-wrap:wrap !important; }
  [data-testid="column"] { min-width:100% !important; width:100% !important; flex:1 1 100% !important; }
  .demo-notice, .hero, .metric-card, .section-card, .dossier, .inspector {
    width:100% !important; max-width:100% !important; box-sizing:border-box !important;
  }
  h1 { font-size:2rem !important; }
  .hero { padding:1.25rem; }
  .hero h2, .hero p, .lead { overflow-wrap:anywhere; }
  .hero-grid { gap:.8rem; }
  .hero-stat { min-width:42%; padding-right:.6rem; }
  .readiness-block { grid-template-columns:90px 1fr; }
  .readiness-ring { width:88px; height:88px; }
  .readiness-ring:before { width:66px; height:66px; }
  .inspector-grid { grid-template-columns:1fr; }
  .recruit-hero-stats, .integration-strip { display:grid; grid-template-columns:1fr; width:100%; }
  .recruit-hero-stats div { min-width:0; }
  .funnel-grid { grid-template-columns:1fr; }
}
@media (prefers-reduced-motion: reduce) {
  *, *:before, *:after { scroll-behavior:auto !important; transition:none !important; animation:none !important; }
}
</style>
""",
    unsafe_allow_html=True,
)


def safe(value: Any) -> str:
    return escape(str(value))


def status_badge(status: str) -> str:
    css_class = status.lower().replace(" ", "-")
    if status == "Ready" and css_class == "ready":
        css_class = "ready"
    return f'<span class="status {css_class}">{safe(status)}</span>'


def metric_card(
    label: str,
    value: str,
    detail: str,
    trend: str,
    tone: str = "",
) -> str:
    trend_tone = tone if tone in {"risk", "danger"} else ""
    return f"""
    <div class="metric-card {tone}">
      <div class="metric-label">{safe(label)}</div>
      <div class="metric-value">{safe(value)}</div>
      <div class="metric-detail">{safe(detail)}</div>
      <div class="metric-trend {trend_tone}">{safe(trend)}</div>
    </div>
    """


def page_header(eyebrow: str, title: str, subtitle: str) -> None:
    st.markdown(f'<div class="eyebrow">{safe(eyebrow)}</div>', unsafe_allow_html=True)
    st.title(title)
    st.markdown(f'<p class="lead">{safe(subtitle)}</p>', unsafe_allow_html=True)


def format_date(value: str, include_year: bool = False) -> str:
    pattern = "%b %d, %Y" if include_year else "%b %d"
    return datetime.fromisoformat(value).strftime(pattern)


def render_notice() -> None:
    st.markdown(
        """
        <div class="demo-notice" role="note">
          <div class="notice-icon">!</div>
          <div><strong>Synthetic product demonstration.</strong> Do not enter real employee information, credentials, payroll data, medical information, or confidential documents. Changes reset with this browser session.</div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_sidebar() -> str:
    with st.sidebar:
        st.markdown(
            f"""
            <div class="brand-lockup">
              <div class="brand-mark">{BRAND_MARK_SVG}</div>
              <div class="brand-wordmark">
                <div class="brand-company">Catalyst</div>
                <div class="brand-division">Innovations</div>
                <div class="brand-product">PeopleFlow</div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
        page = st.radio(
            "Primary workspace navigation",
            PAGES,
            key="nav_choice",
            label_visibility="collapsed",
        )
        st.markdown(
            """
            <div class="tenant-card">
              <div class="tenant-label"><span class="live-dot"></span>DEMO WORKSPACE</div>
              <div class="tenant-name">Northstar Fabrication Group</div>
              <div class="tenant-user">Jordan Kim &middot; HR Administrator</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
        st.button(
            "Reset synthetic demo",
            width="stretch",
            on_click=reset_demo,
            help="Restore every task, employee, and audit event to the original demo state.",
        )
        st.caption("Pilot release P2.1 · Catalyst branded")
    return page


def render_command_center() -> None:
    demo = st.session_state.demo
    employees = demo["employees"]
    tasks = demo["tasks"]
    employee_states = {employee["id"]: readiness(demo, employee["id"]) for employee in employees}
    average = (
        round(sum(item["score"] for item in employee_states.values()) / len(employees))
        if employees
        else 100
    )
    blockers = sum(len(item["blockers"]) for item in employee_states.values())
    actionable = sum(
        len(item["actionable_blockers"]) for item in employee_states.values()
    )
    overdue = sum(1 for task in tasks if is_overdue(task))
    ava = employee_by_id(demo, "emp-ava") or employees[0]
    ava_state = employee_states[ava["id"]]

    page_header(
        "Operations intelligence",
        "Day One command center",
        "A decision-ready view of who is starting, what can prevent success, and which owner should act next.",
    )
    st.markdown(
        f"""
        <div class="hero">
          <div class="hero-kicker">Priority readiness brief &middot; {safe(DEMO_TODAY.strftime('%A, %B %d'))}</div>
          <h2>{actionable} actions can remove the most immediate Day One risk.</h2>
          <p>{safe(ava['name'])} starts in {days_to_start(ava)} days. Certification review and PPE preparation are the next controllable actions; the safety orientation unlocks automatically after its prerequisite clears.</p>
          <div class="hero-grid">
            <div class="hero-stat"><div class="hero-value">{ava_state['score']}%</div><div class="hero-label">Ava readiness</div></div>
            <div class="hero-stat"><div class="hero-value">{len(ava_state['actionable_blockers'])}</div><div class="hero-label">Actionable blockers</div></div>
            <div class="hero-stat"><div class="hero-value">{len(ava_state['blockers'])}</div><div class="hero-label">Total blocker chain</div></div>
            <div class="hero-stat"><div class="hero-value">{format_date(ava['start_date'])}</div><div class="hero-label">Start date</div></div>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    hero_action_1, hero_action_2, hero_spacer = st.columns([1, 1, 3])
    hero_action_1.button(
        "Open Ava's dossier",
        type="primary",
        width="stretch",
        on_click=go_to,
        args=("People", "emp-ava", None),
    )
    hero_action_2.button(
        "Resolve certification",
        width="stretch",
        on_click=go_to,
        args=("Task cockpit", "emp-ava", "t03"),
    )

    metric_columns = st.columns(4)
    metric_values = [
        ("Starting soon", str(len(employees)), "Across active onboarding", "2 within seven days", ""),
        ("Average readiness", f"{average}%", "Required applicable work", "+8 points this week", "good"),
        ("Active blockers", str(blockers), "Includes dependency chains", f"{actionable} actionable now", "danger"),
        ("Overdue work", str(overdue), "Past due and incomplete", "Owner attention required", "risk"),
    ]
    for column, values in zip(metric_columns, metric_values):
        column.markdown(metric_card(*values), unsafe_allow_html=True)

    left, right = st.columns([1.62, 1], gap="large")
    with left:
        st.markdown(
            """
            <div class="section-header" style="margin-top:1.35rem">
              <div><h2>Readiness risk queue</h2><p>Ordered by start proximity, blocker impact, and due date.</p></div>
              <span class="status critical">Live priority</span>
            </div>
            """,
            unsafe_allow_html=True,
        )
        risk_employees = sorted(
            [employee for employee in employees if employee_states[employee["id"]]["blockers"]],
            key=lambda employee: (days_to_start(employee), -len(employee_states[employee["id"]]["blockers"])),
        )
        for employee in risk_employees:
            state = employee_states[employee["id"]]
            with st.container(border=True):
                person_col, start_col, ready_col, action_col = st.columns([2.2, 1, 1.15, .72])
                person_col.markdown(
                    f'<span class="avatar">{safe(employee["initials"])}</span><span class="risk-title">{safe(employee["name"])}</span><div class="row-meta" style="margin-left:3.35rem">{safe(employee["position"])} &middot; {safe(employee["location"])}</div>',
                    unsafe_allow_html=True,
                )
                start_col.markdown(
                    f'<div class="micro-label">Starts</div><div class="value-line">{format_date(employee["start_date"])}</div><div class="row-meta">{days_to_start(employee)} days</div>',
                    unsafe_allow_html=True,
                )
                ready_col.markdown(
                    f'<div class="micro-label">Readiness</div><div class="value-line">{state["score"]}%</div><div class="progress-track"><div class="progress-fill risk" style="width:{state["score"]}%"></div></div><div class="row-meta">{len(state["blockers"])} blockers</div>',
                    unsafe_allow_html=True,
                )
                action_col.button(
                    "Inspect",
                    key=f"risk-{employee['id']}",
                    width="stretch",
                    on_click=go_to,
                    args=("People", employee["id"], None),
                )
    with right:
        workload = department_workload(demo)
        departments = sorted(workload, key=lambda item: workload[item]["open"], reverse=True)
        figure = go.Figure()
        figure.add_trace(
            go.Bar(
                x=[workload[item]["open"] - workload[item]["blocked"] for item in departments],
                y=departments,
                name="Actionable",
                orientation="h",
                marker_color="#2b6da8",
                hovertemplate="%{y}: %{x} actionable<extra></extra>",
            )
        )
        figure.add_trace(
            go.Bar(
                x=[workload[item]["blocked"] for item in departments],
                y=departments,
                name="Waiting",
                orientation="h",
                marker_color="#d6a255",
                hovertemplate="%{y}: %{x} waiting<extra></extra>",
            )
        )
        figure.update_layout(
            title=dict(text="Open work by department", font=dict(size=16, color="#111a28")),
            height=332,
            margin=dict(l=0, r=12, t=55, b=18),
            barmode="stack",
            paper_bgcolor="rgba(255,255,255,.85)",
            plot_bgcolor="rgba(0,0,0,0)",
            font=dict(family="DM Sans", color="#637083", size=10),
            xaxis=dict(showgrid=True, gridcolor="#e2e8f0", title=None),
            yaxis=dict(autorange="reversed", title=None),
            legend=dict(orientation="h", y=-.16, x=0),
        )
        st.plotly_chart(figure, width="stretch", config={"displayModeBar": False})
        st.markdown(
            """
            <div class="section-card">
              <div class="micro-label">Recommended next action</div>
              <div class="risk-title" style="margin:.35rem 0">Clear certification review</div>
              <div class="row-meta">Completing one Safety-owned task unlocks Ava's orientation and removes a dependency bottleneck.</div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    outlook_col, activity_col = st.columns([1.35, 1], gap="large")
    with outlook_col:
        dates = [DEMO_TODAY + timedelta(days=offset) for offset in [0, 2, 4, 6, 8, 12, 16]]
        projection = [average, min(100, average + 9), min(100, average + 18), min(100, average + 28), min(100, average + 34), min(100, average + 42), min(100, average + 47)]
        outlook = go.Figure(
            go.Scatter(
                x=dates,
                y=projection,
                mode="lines+markers",
                line=dict(color="#235f9f", width=3, shape="spline"),
                marker=dict(size=7, color="#ffffff", line=dict(color="#235f9f", width=2)),
                fill="tozeroy",
                fillcolor="rgba(58,135,202,.12)",
                hovertemplate="%{x|%b %d}: %{y}% projected readiness<extra></extra>",
            )
        )
        outlook.update_layout(
            title=dict(text="14-day readiness outlook", font=dict(size=16, color="#111a28")),
            height=300,
            margin=dict(l=10, r=10, t=55, b=20),
            paper_bgcolor="rgba(255,255,255,.85)",
            plot_bgcolor="rgba(0,0,0,0)",
            font=dict(family="DM Sans", color="#637083", size=10),
            yaxis=dict(range=[0, 100], ticksuffix="%", gridcolor="#e2e8f0", title=None),
            xaxis=dict(showgrid=False, title=None),
        )
        st.plotly_chart(outlook, width="stretch", config={"displayModeBar": False})
    with activity_col:
        st.markdown(
            '<div class="section-card"><div class="section-header"><div><h2>Recent decisions</h2><p>Attributable events from this demo session.</p></div></div>',
            unsafe_allow_html=True,
        )
        for event in st.session_state.audit[:4]:
            st.markdown(
                f'<div class="validation-row"><div class="check">C</div><div><div class="validation-title">{safe(event["event"])}</div><div class="validation-detail">{safe(event["actor"])} &middot; {safe(event["time"])}</div></div></div>',
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)


def render_recruiting_intelligence() -> None:
    recruiting = load_recruiting_fixture()
    candidates = recruiting["candidates"]
    reviews = st.session_state.recruiting_reviews
    unresolved = sum(
        1
        for candidate in candidates
        for finding in candidate["findings"]
        if finding["id"] not in reviews
    )
    unclear_required = sum(
        1
        for candidate in candidates
        for finding in candidate["findings"]
        if finding["importance"] == "Required"
        and finding["decision"] == "UNCLEAR"
    )

    page_header(
        "ATS-connected intelligence",
        "Recruiting evidence command center",
        "A synthetic, evidence-first recruiting workspace where AI extracts cited facts and people retain every candidate decision.",
    )
    st.markdown(
        f"""
        <div class="recruit-hero">
          <div>
            <div class="hero-kicker">Needs attention now</div>
            <strong>{unresolved}</strong>
            <p>criterion findings still need a recruiter decision. No candidate is ranked, recommended, advanced, or rejected by this demonstration.</p>
          </div>
          <div class="recruit-hero-stats">
            <div><strong>{len(candidates)}</strong><span>synthetic applicants</span></div>
            <div><strong>{unclear_required}</strong><span>required criteria unclear</span></div>
            <div><strong>0</strong><span>AI dispositions</span></div>
          </div>
        </div>
        <div class="recruit-guardrail"><strong>Decision boundary:</strong> every finding is tied to an approved criterion and authorized document passage. Missing evidence stays UNCLEAR. Only a human recruiter can make a disposition.</div>
        """,
        unsafe_allow_html=True,
    )

    stage_counts = recruiting["stage_counts"]
    max_stage = max(stage_counts.values())
    funnel_cards = "".join(
        f'<div class="funnel-card" style="--width:{max(8, round(count / max_stage * 100))}%"><div class="funnel-name">{safe(stage)}</div><div class="funnel-count">{count}</div></div>'
        for stage, count in stage_counts.items()
    )
    st.markdown(
        f'<div class="section-header"><div><h2>Recruiting funnel</h2><p>Stage volume remains synchronized from the external ATS.</p></div>{status_badge("Synthetic")}</div><div class="funnel-grid">{funnel_cards}</div>',
        unsafe_allow_html=True,
    )

    candidate_ids = [candidate["id"] for candidate in candidates]
    candidate_names = {candidate["id"]: candidate["name"] for candidate in candidates}
    if st.session_state.selected_candidate_id not in candidate_ids:
        st.session_state.selected_candidate_id = candidate_ids[0]
    selected_id = st.selectbox(
        "Candidate evidence workspace",
        candidate_ids,
        format_func=lambda candidate_id: candidate_names[candidate_id],
        key="selected_candidate_id",
    )
    candidate = next(item for item in candidates if item["id"] == selected_id)

    document_column, evidence_column = st.columns([.9, 1.45], gap="large")
    with document_column:
        st.markdown(
            f"""
            <div class="candidate-dossier">
              <div class="eyebrow">Authorized candidate document</div>
              <h3><span class="avatar">{safe(candidate["initials"])}</span>{safe(candidate["name"])}</h3>
              <div class="candidate-meta">{safe(recruiting["requisition"]["title"])} &middot; {safe(candidate["source"])} &middot; Applied {format_date(candidate["applied"], include_year=True)}</div>
              <div class="resume-panel">
                <div class="resume-label">{safe(candidate["document"])}</div>
                {safe(candidate["summary"])}
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
        st.caption(
            "This pilot intentionally offers no upload control. Production résumés require private storage, malware scanning, extraction, retention controls, and authenticated access."
        )
        if candidate["stage"] == "Hired":
            st.button(
                "Preview onboarding handoff",
                type="primary",
                width="stretch",
                on_click=handle_handoff_preview,
            )
            if st.session_state.recruiting_handoff_previewed:
                st.info(
                    "Preview ready: role, location, manager, start date, and onboarding playbook must be confirmed by an authorized reviewer before employee creation."
                )

    with evidence_column:
        st.markdown(
            '<div class="section-header"><div><h2>Qualification evidence matrix</h2><p>Evidence cards replace opaque fit scores.</p></div></div>',
            unsafe_allow_html=True,
        )
        for finding in candidate["findings"]:
            citation = (
                f'<div class="evidence-quote">&ldquo;{safe(finding["citation"])}&rdquo;<br><span class="micro-label">Synthetic candidate document</span></div>'
                if finding["citation"]
                else '<div class="evidence-empty">No supporting passage found. Absence remains UNCLEAR.</div>'
            )
            review = reviews.get(finding["id"])
            st.markdown(
                f"""
                <div class="evidence-card">
                  <div class="evidence-head">
                    <div><div class="micro-label">{safe(finding["importance"])}</div><h3>{safe(finding["criterion"])}</h3></div>
                    {status_badge(finding["decision"])}
                  </div>
                  <div class="evidence-copy">{safe(finding["rationale"])} &middot; Evidence confidence {finding["confidence"]}%</div>
                  <div class="progress-track"><div class="progress-fill" style="width:{finding["confidence"]}%"></div></div>
                  {citation}
                  {f'<div class="review-chip">Human review: {safe(review)}</div>' if review else ''}
                </div>
                """,
                unsafe_allow_html=True,
            )
            if not review:
                confirm_column, more_info_column = st.columns(2)
                confirm_column.button(
                    "Confirm cited evidence",
                    key=f"confirm-{finding['id']}",
                    width="stretch",
                    on_click=handle_evidence_review,
                    args=(finding["id"], "Confirmed"),
                )
                more_info_column.button(
                    "Need more information",
                    key=f"more-{finding['id']}",
                    width="stretch",
                    on_click=handle_evidence_review,
                    args=(finding["id"], "Needs more information"),
                )

    st.markdown(
        """
        <div class="integration-strip">
          <div class="integration"><div class="micro-label">Source of record</div><div class="integration-name">CSV + signed webhook</div><div class="integration-detail">Greenhouse and Lever use the same normalized adapter contract.</div></div>
          <div class="integration"><div class="micro-label">Partner gate</div><div class="integration-name">Indeed + LinkedIn locked</div><div class="integration-detail">Activation requires an approved partner agreement and certified adapter.</div></div>
          <div class="integration"><div class="micro-label">Governance</div><div class="integration-name">200-case evaluation suite</div><div class="integration-detail">Prompt, model, rubric, citations, reviewer decisions, and costs are versioned.</div></div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_people() -> None:
    demo = st.session_state.demo
    employees = demo["employees"]
    names = [employee["name"] for employee in employees]
    if st.session_state.get("people_employee_selector") not in names:
        st.session_state.people_employee_selector = names[0]

    page_header(
        "Employee readiness",
        "Onboarding dossier",
        "One explainable record for the employee journey, cross-functional work, dependencies, and every material decision.",
    )
    control_1, control_2, control_3 = st.columns([1.6, 1, 1])
    selected_name = control_1.selectbox(
        "Employee",
        names,
        key="people_employee_selector",
    )
    control_2.selectbox(
        "View",
        ["Active onboarding", "Starting in 14 days", "Blocked only"],
        key="people_view_filter",
    )
    control_3.selectbox(
        "Location",
        ["All locations", *sorted({employee["location"] for employee in employees})],
        key="people_location_filter",
    )
    employee = next(item for item in employees if item["name"] == selected_name)
    st.session_state.selected_employee_id = employee["id"]
    state = readiness(demo, employee["id"])

    readiness_copy = (
        "All required work is complete and no Day One blocker remains."
        if state["designation"] == "Ready"
        else f"{len(state['blockers'])} blocking items prevent a Ready designation. Optional work does not reduce this score."
    )
    st.markdown(
        f"""
        <div class="dossier">
          <div>
            <div class="dossier-person">
              <span class="avatar large">{safe(employee["initials"])}</span>
              <div><div class="dossier-name">{safe(employee["name"])}</div><div class="dossier-role">{safe(employee["position"])} &middot; {safe(employee["location"])}</div></div>
            </div>
            <div class="dossier-facts">
              <div class="fact"><div class="micro-label">Start date</div><strong>{format_date(employee["start_date"], True)}</strong></div>
              <div class="fact"><div class="micro-label">Manager</div><strong>{safe(employee["manager"])}</strong></div>
              <div class="fact"><div class="micro-label">Arrangement</div><strong>{safe(employee["work_arrangement"])}</strong></div>
              <div class="fact"><div class="micro-label">Workflow</div><strong>{safe(employee["workflow"])}</strong></div>
            </div>
          </div>
          <div class="readiness-block">
            <div class="readiness-ring" style="--score:{state['score']}"><strong>{state['score']}%</strong></div>
            <div class="readiness-copy"><div class="micro-label">Explainable readiness</div><h3>{safe(state["designation"])}</h3><p>{safe(readiness_copy)}</p></div>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    task_tab, journey_tab, profile_tab, activity_tab = st.tabs(
        ["Tasks and blockers", "Journey", "Profile", "Activity"]
    )
    employee_tasks = tasks_for_employee(demo, employee["id"])
    with task_tab:
        top_left, top_right = st.columns([2, 1])
        top_left.markdown(
            f"#### {state['remaining']} required actions remaining"
        )
        top_right.markdown(
            f"<div style='text-align:right'>{status_badge(state['designation'])}</div>",
            unsafe_allow_html=True,
        )
        ordered = sorted(
            employee_tasks,
            key=lambda task: (
                task["status"] == "Completed",
                not task["blocking"],
                task["due_date"],
            ),
        )
        for task in ordered:
            with st.container(border=True):
                title_col, owner_col, state_col, action_col = st.columns([2.2, 1.15, .85, .65])
                title_col.markdown(
                    f'<div class="task-title">{safe(task["title"])}</div><div class="row-meta">{safe(task["stage"])} &middot; Due {format_date(task["due_date"], True)}{" &middot; Day One blocker" if task["blocking"] else ""}</div>',
                    unsafe_allow_html=True,
                )
                owner_col.markdown(
                    f'<div class="micro-label">Owner</div><div class="value-line">{safe(task["owner"])}</div><div class="row-meta">{safe(task["department"])}</div>',
                    unsafe_allow_html=True,
                )
                state_col.markdown(status_badge(task["status"]), unsafe_allow_html=True)
                action_col.button(
                    "Open",
                    key=f"person-task-{task['id']}",
                    width="stretch",
                    on_click=go_to,
                    args=("Task cockpit", employee["id"], task["id"]),
                )
    with journey_tab:
        st.markdown(
            '<div class="section-card"><div class="section-header"><div><h2>Cross-functional journey</h2><p>Stages stay stable while task applicability and ownership remain explicit.</p></div></div>',
            unsafe_allow_html=True,
        )
        for stage in STAGE_ORDER:
            stage_tasks = [task for task in employee_tasks if task["stage"] == stage]
            if not stage_tasks:
                continue
            completed = sum(task["status"] == "Completed" for task in stage_tasks)
            task_names = ", ".join(task["title"] for task in stage_tasks[:3])
            st.markdown(
                f'<div class="stage-lane"><div class="stage-name">{safe(stage)}</div><div><div class="stage-tasks">{safe(task_names)}</div><div class="progress-track"><div class="progress-fill" style="width:{round(completed/len(stage_tasks)*100)}%"></div></div></div><div class="stage-count">{completed}/{len(stage_tasks)} complete</div></div>',
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)
    with profile_tab:
        profile_columns = st.columns(3)
        profile_items = [
            ("Department", employee["department"]),
            ("Employment type", employee["employment_type"]),
            ("Work arrangement", employee["work_arrangement"]),
            ("Manager", employee["manager"]),
            ("Location", employee["location"]),
            ("Template", employee["workflow"]),
        ]
        for column, item in zip(profile_columns * 2, profile_items):
            column.markdown(
                f'<div class="section-card"><div class="micro-label">{safe(item[0])}</div><div class="value-line" style="margin-top:.35rem">{safe(item[1])}</div></div>',
                unsafe_allow_html=True,
            )
        st.info(
            "This public pilot intentionally excludes addresses, compensation, government identifiers, health data, banking information, and private documents."
        )
    with activity_tab:
        events = [
            event
            for event in st.session_state.audit
            if event["entity_id"] == employee["id"]
        ]
        if not events:
            st.info("No synthetic activity has been recorded for this employee yet.")
        for event in events:
            st.markdown(
                f'<div class="audit-line"><div class="audit-time">{safe(event["time"])}</div><div class="audit-actor">{safe(event["actor"])}</div><div class="audit-event"><strong>{safe(event["category"])}</strong><br>{safe(event["event"])}</div></div>',
                unsafe_allow_html=True,
            )


def render_task_inspector(task: dict[str, Any]) -> None:
    demo = st.session_state.demo
    employee = employee_by_id(demo, task["employee_id"])
    dependencies = [
        task_by_id(demo, dependency_id)
        for dependency_id in task.get("depends_on", [])
    ]
    dependencies = [item for item in dependencies if item]
    dependency_text = (
        ", ".join(
            f"{item['title']} ({item['status']})" for item in dependencies
        )
        if dependencies
        else "No prerequisites. This task can be worked independently."
    )
    status_text = "Escalated" if task.get("escalated") else task["status"]
    st.markdown(
        f"""
        <div class="inspector">
          <div class="micro-label">Task command detail</div>
          <div class="inspector-title">{safe(task["title"])}</div>
          <div>{status_badge(status_text)} &nbsp; {status_badge(task["priority"])}</div>
          <p class="task-description">{safe(task["description"])}</p>
          <div class="inspector-grid">
            <div class="inspector-cell"><div class="micro-label">Employee</div><strong>{safe(employee["name"] if employee else "Unknown")}</strong></div>
            <div class="inspector-cell"><div class="micro-label">Owner</div><strong>{safe(task["owner"])}</strong></div>
            <div class="inspector-cell"><div class="micro-label">Due</div><strong>{format_date(task["due_date"], True)}</strong></div>
            <div class="inspector-cell"><div class="micro-label">Impact</div><strong>{"Day One blocker" if task["blocking"] else "Required readiness"}</strong></div>
          </div>
          <div class="dependency"><strong>Dependency path:</strong> {safe(dependency_text)}</div>
          <div class="evidence" style="margin-top:.55rem"><strong>Evidence:</strong> {safe(task["evidence"])}</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    action_1, action_2, action_3, action_4 = st.columns([1, 1, 1, 2])
    action_1.button(
        "Start work",
        key=f"start-{task['id']}",
        width="stretch",
        disabled=task["status"] not in {"Ready", "In progress"},
        on_click=handle_start,
        args=(task["id"],),
    )
    action_2.button(
        "Complete",
        key=f"complete-{task['id']}",
        type="primary",
        width="stretch",
        disabled=task["status"] in {"Blocked", "Completed"},
        on_click=handle_complete,
        args=(task["id"],),
    )
    action_3.button(
        "Escalate",
        key=f"escalate-{task['id']}",
        width="stretch",
        disabled=task["status"] == "Completed" or task.get("escalated", False),
        on_click=handle_escalate,
        args=(task["id"],),
    )
    if employee:
        action_4.button(
            "Open employee dossier",
            key=f"inspector-person-{task['id']}",
            width="stretch",
            on_click=go_to,
            args=("People", employee["id"], task["id"]),
        )


def render_task_cockpit() -> None:
    demo = st.session_state.demo
    tasks = demo["tasks"]
    page_header(
        "Owned execution",
        "Task cockpit",
        "A cross-functional work queue designed around priority, dependency impact, ownership, and the next safe action.",
    )

    selected = task_by_id(demo, st.session_state.get("selected_task_id", "t03"))
    if selected:
        render_task_inspector(selected)

    st.markdown("### Work queue")
    filter_1, filter_2, filter_3, filter_4 = st.columns([1.15, 1.15, 1, 1])
    team = filter_1.selectbox(
        "Owner team",
        ["All teams", *sorted({task["department"] for task in tasks})],
        key="task_team_filter",
    )
    priority = filter_2.selectbox(
        "Priority",
        ["All priorities", "Critical", "High", "Normal"],
        key="task_priority_filter",
    )
    state_filter = filter_3.selectbox(
        "State",
        ["Open work", "Actionable", "Blocked", "Completed"],
        key="task_state_filter",
    )
    search = filter_4.text_input(
        "Search synthetic tasks",
        placeholder="Task or employee",
        key="task_search",
    )
    visible = tasks
    if team != "All teams":
        visible = [task for task in visible if task["department"] == team]
    if priority != "All priorities":
        visible = [task for task in visible if task["priority"] == priority]
    if state_filter == "Open work":
        visible = [task for task in visible if task["status"] != "Completed"]
    elif state_filter == "Actionable":
        visible = [task for task in visible if task["status"] in {"Ready", "In progress"}]
    elif state_filter == "Blocked":
        visible = [task for task in visible if task["status"] == "Blocked"]
    else:
        visible = [task for task in visible if task["status"] == "Completed"]
    if search.strip():
        needle = search.strip().lower()
        visible = [
            task
            for task in visible
            if needle in task["title"].lower()
            or needle
            in (
                employee_by_id(demo, task["employee_id"]) or {"name": ""}
            )["name"].lower()
        ]
    visible.sort(
        key=lambda task: (
            task["status"] == "Completed",
            {"Critical": 0, "High": 1, "Normal": 2}.get(task["priority"], 3),
            task["due_date"],
        )
    )
    st.caption(f"{len(visible)} tasks match this operational view.")
    for task in visible:
        employee = employee_by_id(demo, task["employee_id"])
        with st.container(border=True):
            title_col, owner_col, due_col, state_col, action_col = st.columns([2.25, 1.15, .85, .82, .62])
            flags = []
            if task["blocking"]:
                flags.append("Day One blocker")
            if is_overdue(task):
                flags.append("Overdue")
            if task.get("escalated"):
                flags.append("Escalated")
            title_col.markdown(
                f'<div class="task-title">{safe(task["title"])}</div><div class="row-meta">{safe(employee["name"] if employee else "Employee")} &middot; {safe(task["stage"])}{" &middot; " + safe(" / ".join(flags)) if flags else ""}</div>',
                unsafe_allow_html=True,
            )
            owner_col.markdown(
                f'<div class="micro-label">Owner</div><div class="value-line">{safe(task["owner"])}</div><div class="row-meta">{safe(task["department"])}</div>',
                unsafe_allow_html=True,
            )
            due_col.markdown(
                f'<div class="micro-label">Due</div><div class="value-line">{format_date(task["due_date"])}</div><div class="row-meta">{safe(task["priority"])}</div>',
                unsafe_allow_html=True,
            )
            state_col.markdown(
                status_badge("Escalated" if task.get("escalated") else task["status"]),
                unsafe_allow_html=True,
            )
            action_col.button(
                "Inspect",
                key=f"queue-open-{task['id']}",
                width="stretch",
                on_click=go_to,
                args=("Task cockpit", task["employee_id"], task["id"]),
            )
    if not visible:
        st.success("This operational view is clear.")


def render_launch_center() -> None:
    demo = st.session_state.demo
    page_header(
        "Controlled workflow launch",
        "Launch center",
        "Preview applicability, ownership, dependencies, and calculated dates before an immutable workflow version creates any work.",
    )
    st.markdown(
        """
        <div class="stepper" aria-label="Launch workflow steps">
          <div class="step active"><strong>1 &middot; Employee</strong>Choose a synthetic scenario</div>
          <div class="step active"><strong>2 &middot; Template</strong>Select a published version</div>
          <div class="step active"><strong>3 &middot; Preview</strong>Validate generated work</div>
          <div class="step"><strong>4 &middot; Confirm</strong>Launch and audit</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    scenario_labels = {
        "riley": "Riley Parker - CNC Machinist",
        "morgan": "Morgan Ellis - Financial Planning Analyst",
    }
    label_to_id = {label: scenario_id for scenario_id, label in scenario_labels.items()}
    selection = st.selectbox(
        "Synthetic employee scenario",
        list(label_to_id),
        key="launch_scenario_label",
    )
    scenario_id = label_to_id[selection]
    scenario = LAUNCH_SCENARIOS[scenario_id]
    preview = scenario_preview(scenario_id)
    existing = employee_by_id(demo, scenario["id"])

    summary_col, template_col = st.columns([1.35, 1], gap="large")
    with summary_col:
        st.markdown(
            f"""
            <div class="dossier" style="grid-template-columns:1fr">
              <div class="dossier-person"><span class="avatar large">{safe(scenario["initials"])}</span><div><div class="dossier-name">{safe(scenario["name"])}</div><div class="dossier-role">{safe(scenario["position"])} &middot; {safe(scenario["location"])}</div></div></div>
              <div class="dossier-facts">
                <div class="fact"><div class="micro-label">Starts</div><strong>{format_date(scenario["start_date"], True)}</strong></div>
                <div class="fact"><div class="micro-label">Manager</div><strong>{safe(scenario["manager"])}</strong></div>
                <div class="fact"><div class="micro-label">Arrangement</div><strong>{safe(scenario["work_arrangement"])}</strong></div>
              </div>
              <p class="task-description">{safe(scenario["summary"])}</p>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with template_col:
        st.markdown(
            f"""
            <div class="section-card">
              <div class="micro-label">Immutable published template</div>
              <h2 style="margin:.45rem 0 !important">{safe(scenario["workflow"])}</h2>
              <div>{status_badge("Published")}</div>
              <div class="dossier-facts">
                <div class="fact"><div class="micro-label">Version</div><strong>v{scenario["template_version"]}</strong></div>
                <div class="fact"><div class="micro-label">Applicable</div><strong>{len(preview)} tasks</strong></div>
                <div class="fact"><div class="micro-label">Blockers</div><strong>{sum(item["blocking"] for item in preview)}</strong></div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    condition_columns = st.columns(3)
    rules = [
        ("Role", f"{scenario['position']} activates role-specific work."),
        ("Work site", f"{scenario['location']} selects local access and equipment rules."),
        ("Arrangement", f"{scenario['work_arrangement']} controls shipping and first-day instructions."),
    ]
    for column, (title, detail) in zip(condition_columns, rules):
        column.markdown(
            f'<div class="rule-card"><div class="rule-icon">R</div><div class="validation-title">{safe(title)} condition</div><div class="validation-detail">{safe(detail)}</div></div>',
            unsafe_allow_html=True,
        )

    st.markdown("### Generated work preview")
    for item in preview:
        with st.container(border=True):
            title_col, owner_col, due_col, impact_col = st.columns([2.25, 1.2, .9, 1])
            title_col.markdown(
                f'<div class="task-title">{safe(item["title"])}</div><div class="row-meta">{safe(item["stage"])} &middot; {item["dependencies"]} prerequisite{"s" if item["dependencies"] != 1 else ""}</div>',
                unsafe_allow_html=True,
            )
            owner_col.markdown(
                f'<div class="micro-label">Owner</div><div class="value-line">{safe(item["owner"])}</div><div class="row-meta">{safe(item["department"])}</div>',
                unsafe_allow_html=True,
            )
            due_col.markdown(
                f'<div class="micro-label">Calculated due</div><div class="value-line">{format_date(item["due_date"])}</div>',
                unsafe_allow_html=True,
            )
            impact_col.markdown(
                status_badge("Critical" if item["blocking"] else "Required"),
                unsafe_allow_html=True,
            )

    launch_left, launch_mid, launch_right = st.columns([1.2, 1.2, 2.6])
    launch_left.button(
        "Launch synthetic onboarding",
        type="primary",
        width="stretch",
        disabled=existing is not None,
        on_click=handle_launch,
        args=(scenario_id,),
        help="Creates employee and task records only in this browser session.",
    )
    if existing:
        launch_mid.button(
            "View launched dossier",
            width="stretch",
            on_click=go_to,
            args=("People", existing["id"], None),
        )
        launch_right.success("This synthetic scenario has been launched and audited.")
    else:
        launch_right.caption(
            "Confirmation creates session-only synthetic records, recalculates readiness, and appends an audit event."
        )


def render_workflow_studio() -> None:
    demo = st.session_state.demo
    templates = demo["templates"]
    page_header(
        "Versioned playbooks",
        "Workflow studio",
        "Design, test, and publish onboarding logic with deterministic validation and an explicit human approval boundary.",
    )
    template_names = [f"{item['name']} v{item['version']}" for item in templates]
    selected_label = st.selectbox(
        "Published workflow",
        template_names,
        key="workflow_template",
    )
    selected_index = template_names.index(selected_label)
    template = templates[selected_index]

    header_left, header_right = st.columns([1.7, 1], gap="large")
    with header_left:
        st.markdown(
            f"""
            <div class="section-card">
              <div class="micro-label">Published workflow definition</div>
              <h2 style="margin:.4rem 0 !important">{safe(template["name"])}</h2>
              <div>{status_badge("Published")} &nbsp; <span class="context-pill">Immutable v{template["version"]}</span></div>
              <div class="dossier-facts">
                <div class="fact"><div class="micro-label">Stages</div><strong>{template["stages"]}</strong></div>
                <div class="fact"><div class="micro-label">Definitions</div><strong>{template["tasks"]} tasks</strong></div>
                <div class="fact"><div class="micro-label">Last approved</div><strong>Jul 14, 2026</strong></div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with header_right:
        st.markdown(
            """
            <div class="trust-score">
              <div class="micro-label" style="color:#9dc9b6">Template quality</div>
              <div class="trust-value">100%</div>
              <h3>Deterministic checks pass</h3>
              <p>No cycles, missing owners, impossible dates, or unsupported conditions detected in this published version.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    rule_columns = st.columns(4)
    rule_items = [
        ("Ownership", "Every task resolves to a role or named owner."),
        ("Dependencies", "Blocked work unlocks only after required predecessors."),
        ("Conditions", "Role, location, and work arrangement determine applicability."),
        ("Dates", "Due dates calculate from the employee start date."),
    ]
    for column, (title, detail) in zip(rule_columns, rule_items):
        column.markdown(
            f'<div class="rule-card"><div class="rule-icon">V</div><div class="validation-title">{safe(title)}</div><div class="validation-detail">{safe(detail)}</div></div>',
            unsafe_allow_html=True,
        )

    stage_col, validation_col = st.columns([1.25, 1], gap="large")
    with stage_col:
        st.markdown(
            '<div class="section-card"><div class="section-header"><div><h2>Structured stage model</h2><p>List-first editing keeps rules reviewable and accessible.</p></div></div>',
            unsafe_allow_html=True,
        )
        stage_counts = {
            "Preboarding": 4,
            "Access": 4,
            "Compliance": 3,
            "Equipment": 4,
            "First day": 3,
            "First week": max(1, template["tasks"] - 18),
        }
        for index, stage in enumerate(STAGE_ORDER, start=1):
            count = stage_counts.get(stage, 2)
            st.markdown(
                f'<div class="stage-lane"><div class="stage-name">{index:02d} &middot; {safe(stage)}</div><div class="stage-tasks">Ownership, due-date, evidence, and dependency rules</div><div class="stage-count">{count} definitions</div></div>',
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)
    with validation_col:
        st.markdown(
            '<div class="section-card"><div class="section-header"><div><h2>Publish gate</h2><p>Consequential automation stays explainable and human-controlled.</p></div></div>',
            unsafe_allow_html=True,
        )
        checks = [
            ("No circular dependencies", "Graph validation completed across every task definition."),
            ("All required tasks have owners", "Role resolution succeeds for HR, IT, Safety, Facilities, and managers."),
            ("Calculated dates are possible", "Every due-date offset is valid relative to the start date."),
            ("AI cannot publish", "AI-generated drafts require review, edits, and explicit human approval."),
        ]
        for title, detail in checks:
            st.markdown(
                f'<div class="validation-row"><div class="check">OK</div><div><div class="validation-title">{safe(title)}</div><div class="validation-detail">{safe(detail)}</div></div></div>',
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)
        simulation = st.selectbox(
            "Test this version with",
            ["Production welder at Plant A", "Office employee at Plant B", "Remote analyst"],
            key="workflow_simulation_scenario",
        )
        st.button(
            "Run deterministic simulation",
            type="primary",
            width="stretch",
            on_click=lambda: st.session_state.update(workflow_validation=True),
        )
        if st.session_state.get("workflow_validation"):
            st.success(
                f"{simulation}: applicable tasks generated with valid owners, dates, and dependency order."
            )


def render_trust_center() -> None:
    demo = st.session_state.demo
    page_header(
        "Trust and accountability",
        "Trust center",
        "A transparent view of security boundaries, audit evidence, integration posture, and the controls protecting consequential actions.",
    )
    metrics = st.columns(4)
    trust_cards = [
        ("Audit coverage", "100%", "Meaningful demo mutations recorded", "Append-only in production", "good"),
        ("Tenant boundary", "Enforced", "Service layer plus PostgreSQL RLS", "Defense in depth", "good"),
        ("AI autonomy", "0", "Automatic publishes or launches", "Human approval required", "good"),
        ("Data class", "Synthetic", "No production employee records", "Public-safe fixture", ""),
    ]
    for column, values in zip(metrics, trust_cards):
        column.markdown(metric_card(*values), unsafe_allow_html=True)

    controls_tab, audit_tab, integrations_tab = st.tabs(
        ["Security posture", "Audit evidence", "Integrations"]
    )
    with controls_tab:
        control_columns = st.columns(3)
        controls = [
            ("Tenant isolation", "Every tenant-owned production table carries tenant_id; cross-tenant references are rejected.", "Designed"),
            ("Authorization", "Role and permission checks are enforced before business operations and repeated by RLS.", "Designed"),
            ("Evidence handling", "Private object storage, short-lived signed URLs, quarantine, and malware scanning.", "Planned"),
            ("Audit immutability", "Meaningful mutations create attributable tenant-scoped events that business users cannot rewrite.", "Implemented"),
            ("AI safeguards", "Structured output validation, prohibited-data controls, audit metadata, and explicit publication approval.", "Designed"),
            ("Operational recovery", "Durable jobs, retry history, daily backups, point-in-time recovery, and restoration exercises.", "Planned"),
        ]
        for index, (title, detail, state) in enumerate(controls):
            control_columns[index % 3].markdown(
                f'<div class="rule-card" style="margin-bottom:.7rem"><div class="rule-icon">S</div><div class="validation-title">{safe(title)} &nbsp; {status_badge(state)}</div><div class="validation-detail">{safe(detail)}</div></div>',
                unsafe_allow_html=True,
            )
        st.warning(
            "The public Streamlit pilot is a disposable validation surface, not a production security boundary. Real data requires the authenticated Next.js/PostgreSQL deployment and legal review."
        )
    with audit_tab:
        categories = ["All events", *sorted({event["category"] for event in st.session_state.audit})]
        category = st.selectbox("Audit category", categories, key="audit_category")
        events = st.session_state.audit
        if category != "All events":
            events = [event for event in events if event["category"] == category]
        st.markdown(
            '<div class="section-card"><div class="section-header"><div><h2>Append-only event narrative</h2><p>Who did what, when, and to which employee context.</p></div></div>',
            unsafe_allow_html=True,
        )
        for event in events:
            employee = employee_by_id(demo, event["entity_id"])
            st.markdown(
                f'<div class="audit-line"><div class="audit-time">{safe(event["time"])}</div><div class="audit-actor">{safe(event["actor"])}</div><div class="audit-event"><strong>{safe(event["category"])}</strong> &middot; {safe(employee["name"] if employee else "Workspace")}<br>{safe(event["event"])}</div></div>',
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)
    with integrations_tab:
        integration_columns = st.columns(3)
        integrations = [
            ("Microsoft 365", "Framework ready", "Identity, Outlook, Teams, and SharePoint adapters follow the stable workflow slice."),
            ("Transactional email", "Pilot simulated", "Production reminders use durable jobs, retries, delivery IDs, and redacted logs."),
            ("Outbound webhooks", "Contract designed", "Signed delivery payloads include idempotent delivery IDs and retry history."),
        ]
        for column, (name, state, detail) in zip(integration_columns, integrations):
            column.markdown(
                f'<div class="integration"><div class="micro-label">Integration</div><div class="integration-name">{safe(name)}</div><div style="margin-top:.45rem">{status_badge(state)}</div><div class="integration-detail">{safe(detail)}</div></div>',
                unsafe_allow_html=True,
            )
        st.info(
            "No external credentials or live integrations are present in this public demo."
        )


page = render_sidebar()
render_notice()

if st.session_state.get("action_notice"):
    st.toast(st.session_state.action_notice)
    st.session_state.action_notice = ""
if st.session_state.get("action_error"):
    st.error(st.session_state.action_error)
    st.session_state.action_error = ""

if page == "Command center":
    render_command_center()
elif page == "Recruiting intelligence":
    render_recruiting_intelligence()
elif page == "People":
    render_people()
elif page == "Task cockpit":
    render_task_cockpit()
elif page == "Launch center":
    render_launch_center()
elif page == "Workflow studio":
    render_workflow_studio()
else:
    render_trust_center()
