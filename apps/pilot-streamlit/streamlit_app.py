"""Catalyst PeopleFlow public synthetic-data product pilot."""

from __future__ import annotations

import copy
import json
from datetime import date, datetime
from pathlib import Path

import plotly.graph_objects as go
import streamlit as st


APP_DIR = Path(__file__).resolve().parent
FIXTURE_PATH = APP_DIR.parent.parent / "fixtures" / "manufacturing-demo.json"

st.set_page_config(
    page_title="Catalyst PeopleFlow",
    page_icon="◈",
    layout="wide",
    initial_sidebar_state="expanded",
)


@st.cache_data
def load_fixture() -> dict:
    with FIXTURE_PATH.open(encoding="utf-8") as fixture_file:
        return json.load(fixture_file)


def reset_demo() -> None:
    st.session_state.demo = copy.deepcopy(load_fixture())
    st.session_state.audit = [
        {
            "time": "Today, 9:12 AM",
            "actor": "Jordan Kim",
            "event": "Launched Production Welder Onboarding v4 for Ava Martinez",
        },
        {
            "time": "Today, 11:16 AM",
            "actor": "Alex Morgan",
            "event": "Completed Create Microsoft 365 account",
        },
    ]


if "demo" not in st.session_state:
    reset_demo()


def readiness(employee_id: str) -> tuple[int, bool, int, int]:
    required = [
        task
        for task in st.session_state.demo["tasks"]
        if task["employee_id"] == employee_id and task["required"]
    ]
    completed = [task for task in required if task["status"] == "Completed"]
    blockers = [
        task for task in required if task["blocking"] and task["status"] != "Completed"
    ]
    score = round(len(completed) / len(required) * 100) if required else 100
    return score, not blockers and score == 100, len(blockers), len(required) - len(completed)


def status_badge(status: str) -> str:
    klass = status.lower().replace(" ", "-")
    return f'<span class="status {klass}">{status}</span>'


def metric_card(label: str, value: str, detail: str, tone: str = "neutral") -> str:
    return f"""
    <div class="metric-card {tone}">
      <div class="metric-label">{label}</div>
      <div class="metric-value">{value}</div>
      <div class="metric-detail">{detail}</div>
    </div>
    """


st.markdown(
    """
<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700&display=swap');
:root { --ink:#15231f; --muted:#687a74; --line:#dce5e1; --paper:#f6f8f7; --green:#0b6b53; --mint:#dff3e9; --amber:#b2630b; --rose:#b83d52; }
.stApp { background: radial-gradient(circle at 80% 0%, #e4f2ec 0, transparent 26rem), var(--paper); color:var(--ink); font-family:'DM Sans',sans-serif; }
[data-testid="stSidebar"] { background:#112620; border-right:1px solid #244039; }
[data-testid="stSidebar"] * { color:#eff8f4 !important; }
[data-testid="stSidebar"] .stButton button { background:#f1f7f4; color:#173128 !important; border:0; }
h1,h2,h3 { font-family:'Manrope',sans-serif !important; letter-spacing:-.035em; }
.block-container { padding-top:1.4rem; max-width:1500px; }
.safety { border:1px solid #f0d9a5; background:#fff8e6; color:#714b0b; border-radius:12px; padding:.72rem 1rem; font-size:.82rem; margin-bottom:1.1rem; }
.eyebrow { color:var(--green); text-transform:uppercase; letter-spacing:.13em; font-size:.7rem; font-weight:700; }
.page-title { font:700 2.2rem/1.1 'Manrope'; color:var(--ink); margin:.25rem 0 .4rem; }
.subtitle { color:var(--muted); margin-bottom:1.4rem; }
.metric-card { background:rgba(255,255,255,.88); border:1px solid var(--line); border-radius:16px; padding:1.15rem; min-height:128px; box-shadow:0 8px 30px rgba(28,54,46,.04); }
.metric-card.risk { border-top:3px solid #d28b28; }.metric-card.good { border-top:3px solid #31846d; }.metric-card.danger { border-top:3px solid #c95063; }
.metric-label { color:var(--muted); font-size:.77rem; font-weight:600; text-transform:uppercase; letter-spacing:.06em; }
.metric-value { font:700 2rem 'Manrope'; color:var(--ink); margin:.35rem 0 .15rem; }
.metric-detail { color:var(--muted); font-size:.78rem; }
.panel { background:rgba(255,255,255,.92); border:1px solid var(--line); border-radius:18px; padding:1.2rem 1.3rem; box-shadow:0 8px 30px rgba(28,54,46,.04); margin-bottom:1rem; }
.employee-row { display:grid; grid-template-columns:2.1fr 1.15fr 1fr .7fr; gap:1rem; align-items:center; border-top:1px solid #e8eeeb; padding:.85rem 0; }
.employee-name { font-weight:700; color:var(--ink); }.employee-meta { color:var(--muted); font-size:.78rem; }
.avatar { display:inline-grid; place-items:center; width:36px; height:36px; border-radius:10px; background:#dcefe7; color:#175d49; font-weight:700; margin-right:.65rem; }
.status { display:inline-block; border-radius:999px; padding:.25rem .55rem; font-size:.7rem; font-weight:700; background:#edf1ef; color:#53645f; }
.status.completed,.status.on-track { background:#e1f3ea; color:#17634e; }.status.blocked { background:#f8e5e8; color:#9c3345; }.status.at-risk,.status.in-progress { background:#fff0d8; color:#9a5a09; }.status.ready { background:#e7eef8; color:#3a5f8c; }
.progress-track { height:7px; border-radius:99px; background:#e3ebe7; overflow:hidden; margin-top:.35rem; }.progress-fill { height:100%; background:linear-gradient(90deg,#0b6b53,#4aa889); border-radius:99px; }
.task-card { border:1px solid var(--line); border-radius:13px; padding:.85rem 1rem; margin:.5rem 0; background:#fff; }
.task-title { font-weight:700; }.task-meta { color:var(--muted); font-size:.76rem; margin-top:.22rem; }
.risk-callout { border-left:3px solid #c95063; background:#fff4f5; padding:.8rem 1rem; border-radius:8px; color:#74313d; }
div[data-testid="stMetric"] { background:white; border:1px solid var(--line); padding:1rem; border-radius:14px; }
button { border-radius:10px !important; }
@media(max-width:800px){.employee-row{grid-template-columns:1fr}.page-title{font-size:1.75rem}.block-container{padding-left:1rem;padding-right:1rem}}
</style>
""",
    unsafe_allow_html=True,
)

with st.sidebar:
    st.markdown("## ◈ Catalyst")
    st.caption("PEOPLEFLOW  /  PILOT")
    st.markdown("---")
    page = st.radio(
        "Workspace",
        ["Command center", "People", "My tasks", "Templates", "Audit trail"],
        label_visibility="collapsed",
    )
    st.markdown("---")
    st.caption("NORTHSTAR FABRICATION GROUP")
    st.markdown("**Jordan Kim**  \nHR Administrator")
    if st.button("Reset synthetic demo", width="stretch"):
        reset_demo()
        st.rerun()

st.markdown(
    '<div class="safety"><strong>Synthetic demo only.</strong> Do not enter real employee information, credentials, payroll data, medical information, or confidential documents.</div>',
    unsafe_allow_html=True,
)

employees = st.session_state.demo["employees"]
tasks = st.session_state.demo["tasks"]

if page == "Command center":
    st.markdown('<div class="eyebrow">Wednesday, July 22</div>', unsafe_allow_html=True)
    st.markdown('<div class="page-title">Day One command center</div>', unsafe_allow_html=True)
    st.markdown('<div class="subtitle">See what is ready, what is blocked, and where your teams need help.</div>', unsafe_allow_html=True)

    scores = [readiness(employee["id"])[0] for employee in employees]
    blockers = sum(readiness(employee["id"])[2] for employee in employees)
    overdue = sum(
        1
        for task in tasks
        if task["status"] != "Completed" and date.fromisoformat(task["due_date"]) < date(2026, 7, 22)
    )
    columns = st.columns(4)
    cards = [
        ("Starting in 14 days", str(len(employees)), "Across 3 locations", "neutral"),
        ("Average readiness", f"{round(sum(scores)/len(scores))}%", "Required tasks completed", "good"),
        ("Active blockers", str(blockers), "Must clear before Day One", "danger"),
        ("Overdue tasks", str(overdue), "Needs owner attention", "risk"),
    ]
    for column, card in zip(columns, cards):
        column.markdown(metric_card(*card), unsafe_allow_html=True)

    left, right = st.columns([1.8, 1])
    with left:
        st.markdown('<div class="panel"><h3>Upcoming starts</h3><div class="employee-meta">Readiness is calculated from required applicable tasks.</div>', unsafe_allow_html=True)
        for employee in employees:
            score, ready, employee_blockers, remaining = readiness(employee["id"])
            st.markdown(
                f"""<div class="employee-row">
                <div><span class="avatar">{employee['initials']}</span><span class="employee-name">{employee['name']}</span><div class="employee-meta" style="margin-left:3.2rem">{employee['position']} · {employee['location']}</div></div>
                <div><div class="employee-meta">Starts</div><strong>{datetime.fromisoformat(employee['start_date']).strftime('%b %d, %Y')}</strong></div>
                <div><strong>{score}%</strong><div class="progress-track"><div class="progress-fill" style="width:{score}%"></div></div><div class="employee-meta">{remaining} required remaining</div></div>
                <div>{status_badge('Blocked' if employee_blockers else ('Ready' if ready else employee['status']))}</div>
                </div>""",
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)
    with right:
        department_counts = {}
        for task in tasks:
            if task["status"] != "Completed":
                department_counts[task["department"]] = department_counts.get(task["department"], 0) + 1
        figure = go.Figure(
            go.Bar(
                x=list(department_counts.values()),
                y=list(department_counts.keys()),
                orientation="h",
                marker_color="#25775f",
                hovertemplate="%{y}: %{x} open tasks<extra></extra>",
            )
        )
        figure.update_layout(
            title="Open work by department",
            height=310,
            margin=dict(l=0, r=10, t=55, b=20),
            paper_bgcolor="rgba(0,0,0,0)",
            plot_bgcolor="rgba(0,0,0,0)",
            font=dict(family="DM Sans", color="#53645f", size=11),
            xaxis=dict(showgrid=True, gridcolor="#e6ece9", title=None),
            yaxis=dict(autorange="reversed", title=None),
            showlegend=False,
        )
        st.plotly_chart(figure, width="stretch", config={"displayModeBar": False})
        st.markdown('<div class="risk-callout"><strong>Attention needed</strong><br>Contractor insurance is overdue and blocks Liam’s temporary badge.</div>', unsafe_allow_html=True)

elif page == "People":
    st.markdown('<div class="eyebrow">People operations</div><div class="page-title">Onboarding people</div><div class="subtitle">Open an employee record to see readiness, work, and risks.</div>', unsafe_allow_html=True)
    names = {employee["name"]: employee for employee in employees}
    selected_name = st.selectbox("Employee", list(names))
    employee = names[selected_name]
    score, ready, blockers, remaining = readiness(employee["id"])
    st.markdown(f"### {employee['name']}  ·  {score}% ready")
    summary_cols = st.columns(4)
    summary_cols[0].metric("Start date", datetime.fromisoformat(employee["start_date"]).strftime("%b %d"))
    summary_cols[1].metric("Required remaining", remaining)
    summary_cols[2].metric("Blocking items", blockers)
    summary_cols[3].metric("Manager", employee["manager"])
    tab_tasks, tab_profile, tab_activity = st.tabs(["Workflow", "Profile", "Activity"])
    with tab_tasks:
        employee_tasks = [task for task in tasks if task["employee_id"] == employee["id"]]
        if not employee_tasks:
            st.info("This synthetic employee has no generated tasks in the compact pilot fixture.")
        for task in employee_tasks:
            st.markdown(
                f"<div class='task-card'><div class='task-title'>{task['title']} &nbsp; {status_badge(task['status'])}</div><div class='task-meta'>{task['stage']} · {task['department']} · {task['owner']} · Due {task['due_date']}{' · Day One blocker' if task['blocking'] else ''}</div></div>",
                unsafe_allow_html=True,
            )
    with tab_profile:
        st.write({key: employee[key] for key in ["position", "department", "location", "manager", "employment_type", "work_arrangement", "workflow"]})
    with tab_activity:
        for event in st.session_state.audit:
            st.markdown(f"**{event['time']}** — {event['actor']}  \n{event['event']}")

elif page == "My tasks":
    st.markdown('<div class="eyebrow">Department work queue</div><div class="page-title">My tasks</div><div class="subtitle">Complete owned work and immediately update employee readiness.</div>', unsafe_allow_html=True)
    department = st.selectbox("Department queue", sorted({task["department"] for task in tasks}))
    visible_tasks = [task for task in tasks if task["department"] == department and task["status"] != "Completed"]
    if not visible_tasks:
        st.success("This queue is clear.")
    employee_by_id = {employee["id"]: employee for employee in employees}
    for task in visible_tasks:
        with st.container(border=True):
            st.markdown(f"**{task['title']}**  \n{employee_by_id[task['employee_id']]['name']} · Due {task['due_date']} · {task['stage']}")
            st.caption(f"Owner: {task['owner']} · {'Required Day One blocker' if task['blocking'] else 'Required task'}")
            if task["status"] == "Blocked":
                st.warning("Waiting on a prerequisite. Completion is disabled.")
            elif st.button("Mark complete", key=f"complete-{task['id']}"):
                task["status"] = "Completed"
                task["completed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M")
                st.session_state.audit.insert(0, {"time": "Just now", "actor": task["owner"], "event": f"Completed {task['title']}"})
                st.rerun()

elif page == "Templates":
    st.markdown('<div class="eyebrow">Workflow library</div><div class="page-title">Published templates</div><div class="subtitle">Versioned playbooks standardize every onboarding experience.</div>', unsafe_allow_html=True)
    for template in st.session_state.demo["templates"]:
        with st.container(border=True):
            col1, col2, col3 = st.columns([2.2, 1, 1])
            col1.markdown(f"### {template['name']}\nPublished version {template['version']}")
            col2.metric("Stages", template["stages"])
            col3.metric("Tasks", template["tasks"])
    st.info("The production structured editor adds draft versions, conditions, dependency validation, approvals, and launch previews.")

else:
    st.markdown('<div class="eyebrow">Compliance record</div><div class="page-title">Audit trail</div><div class="subtitle">Meaningful activity remains attributable and reviewable.</div>', unsafe_allow_html=True)
    for event in st.session_state.audit:
        with st.container(border=True):
            st.caption(event["time"])
            st.markdown(f"**{event['actor']}**  \n{event['event']}")
    st.caption("The public pilot stores these events in this browser session only. Production audit events are append-only and tenant-scoped in PostgreSQL.")
