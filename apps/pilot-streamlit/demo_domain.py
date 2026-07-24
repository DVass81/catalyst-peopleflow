"""Synthetic domain behavior for the Catalyst PeopleFlow Streamlit pilot."""

from __future__ import annotations

import copy
from datetime import date, datetime, timedelta
from typing import Any


DEMO_TODAY = date(2026, 7, 22)
STAGE_ORDER = ["Preboarding", "Access", "Compliance", "Equipment", "First day", "First week"]

TASK_METADATA: dict[str, dict[str, Any]] = {
    "t01": {
        "priority": "Normal",
        "description": "Confirm that the signed offer is recorded before cross-functional work begins.",
        "evidence": "Signed offer reference CP-1042",
    },
    "t02": {
        "priority": "High",
        "description": "Create Ava's Microsoft 365 identity and baseline access group membership.",
        "evidence": "Microsoft 365 provisioning receipt",
    },
    "t03": {
        "priority": "Critical",
        "description": "Review AWS welding credentials and confirm the required process certifications are current.",
        "evidence": "Two certificates received; one renewal date needs review",
    },
    "t04": {
        "priority": "Critical",
        "description": "Stage the site-approved helmet, gloves, jacket, eye protection, and respiratory kit.",
        "evidence": "PPE kit reservation PPE-8821",
    },
    "t05": {
        "priority": "High",
        "description": "Prepare physical access, locker assignment, and the employee badge packet.",
        "evidence": "Locker A-117 reserved",
    },
    "t06": {
        "priority": "Critical",
        "description": "Schedule the mandatory plant safety orientation after certification review is complete.",
        "depends_on": ["t03"],
        "evidence": "Orientation slot held for July 27 at 7:00 AM",
    },
    "t07": {
        "priority": "Normal",
        "description": "Create the seven-day supervisor check-in and define the initial performance conversation.",
        "depends_on": ["t06"],
        "evidence": "Supervisor review template assigned",
    },
    "t08": {
        "priority": "Normal",
        "description": "Confirm that the signed offer is recorded.",
        "evidence": "Signed offer reference CP-1051",
    },
    "t09": {
        "priority": "High",
        "description": "Provision the quality engineering software bundle and license assignments.",
        "evidence": "License request IT-4820",
    },
    "t10": {
        "priority": "Normal",
        "description": "Prepare the engineering workstation and calibrated monitor.",
        "evidence": "Workstation FA-203",
    },
    "t11": {
        "priority": "Critical",
        "description": "Ship the configured laptop with tracked delivery before the remote start date.",
        "evidence": "Shipping label pending",
    },
    "t12": {
        "priority": "Normal",
        "description": "Send the remote first-day guide and verified meeting links.",
        "evidence": "Guide delivered July 22",
    },
    "t13": {
        "priority": "Critical",
        "description": "Verify active contractor insurance and required coverage limits.",
        "evidence": "Insurance certificate awaiting final review",
    },
    "t14": {
        "priority": "Critical",
        "description": "Issue a temporary access badge after contractor insurance is approved.",
        "depends_on": ["t13"],
        "evidence": "Badge request FAC-1187",
    },
    "t15": {
        "priority": "High",
        "description": "Create role-scoped customer platform access.",
        "evidence": "Access request IT-4864",
    },
}

LAUNCH_SCENARIOS: dict[str, dict[str, Any]] = {
    "riley": {
        "id": "emp-riley",
        "name": "Riley Parker",
        "initials": "RP",
        "position": "CNC Machinist",
        "department": "Operations",
        "location": "Plant A - Cleveland",
        "manager": "Marcus Lee",
        "start_date": "2026-08-17",
        "employment_type": "Full-time",
        "work_arrangement": "On-site",
        "workflow": "Production Welder Onboarding",
        "status": "On track",
        "summary": "Plant-floor employee requiring safety, equipment, badge, and supervisor readiness.",
        "template_version": 4,
        "task_blueprints": [
            ("Confirm signed offer", "Human Resources", "Jordan Kim", -12, True, False, "Preboarding", []),
            ("Validate role certifications", "Safety", "Taylor Reed", -8, True, True, "Compliance", []),
            ("Create Microsoft 365 account", "Information Technology", "Alex Morgan", -7, True, True, "Access", []),
            ("Prepare machining PPE kit", "Safety", "Taylor Reed", -4, True, True, "Equipment", ["cert"]),
            ("Prepare badge and locker", "Facilities", "Elena Ruiz", -3, True, False, "Equipment", []),
            ("Schedule plant safety orientation", "Safety", "Taylor Reed", -1, True, True, "First day", ["cert"]),
            ("Assign seven-day supervisor review", "Operations", "Marcus Lee", 7, True, False, "First week", ["orientation"]),
        ],
    },
    "morgan": {
        "id": "emp-morgan",
        "name": "Morgan Ellis",
        "initials": "ME",
        "position": "Financial Planning Analyst",
        "department": "Finance",
        "location": "Remote - US",
        "manager": "Daniel Brooks",
        "start_date": "2026-08-24",
        "employment_type": "Full-time",
        "work_arrangement": "Remote",
        "workflow": "Remote Employee Onboarding",
        "status": "On track",
        "summary": "Remote employee requiring secure equipment delivery, access, and a coordinated virtual first day.",
        "template_version": 2,
        "task_blueprints": [
            ("Confirm signed offer", "Human Resources", "Jordan Kim", -14, True, False, "Preboarding", []),
            ("Create Microsoft 365 account", "Information Technology", "Alex Morgan", -10, True, True, "Access", []),
            ("Provision finance systems", "Information Technology", "Alex Morgan", -8, True, True, "Access", ["identity"]),
            ("Ship configured laptop", "Information Technology", "Alex Morgan", -6, True, True, "Equipment", []),
            ("Send remote first-day guide", "Human Resources", "Jordan Kim", -3, True, False, "Preboarding", []),
            ("Schedule manager welcome", "Finance", "Daniel Brooks", -1, True, False, "First day", []),
        ],
    },
}


def initialize_demo(fixture: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Return an isolated fixture plus a richer synthetic audit history."""
    demo = copy.deepcopy(fixture)
    for task in demo["tasks"]:
        metadata = TASK_METADATA.get(task["id"], {})
        task["depends_on"] = list(metadata.get("depends_on", []))
        task["priority"] = metadata.get("priority", "Normal")
        task["description"] = metadata.get(
            "description", "Complete this owned onboarding action before its due date."
        )
        task["evidence"] = metadata.get("evidence", "No evidence attached")
        task["escalated"] = False

    audit = [
        {
            "time": "Today, 11:16 AM",
            "actor": "Alex Morgan",
            "event": "Completed Create Microsoft 365 account",
            "category": "Task completed",
            "entity_id": "emp-ava",
        },
        {
            "time": "Today, 10:41 AM",
            "actor": "Catalyst Rules",
            "event": "Flagged welding certification review as a Day One readiness risk",
            "category": "Readiness changed",
            "entity_id": "emp-ava",
        },
        {
            "time": "Today, 9:12 AM",
            "actor": "Jordan Kim",
            "event": "Launched Production Welder Onboarding v4 for Ava Martinez",
            "category": "Workflow launched",
            "entity_id": "emp-ava",
        },
        {
            "time": "Yesterday, 3:40 PM",
            "actor": "Elena Ruiz",
            "event": "Reserved locker A-117 and submitted badge preparation",
            "category": "Evidence added",
            "entity_id": "emp-ava",
        },
        {
            "time": "Jul 21, 2:03 PM",
            "actor": "Jordan Kim",
            "event": "Completed signed-offer verification for Noah Williams",
            "category": "Task completed",
            "entity_id": "emp-noah",
        },
    ]
    reconcile_dependencies(demo)
    return demo, audit


def readiness(demo: dict[str, Any], employee_id: str) -> dict[str, Any]:
    required = [
        task
        for task in demo["tasks"]
        if task["employee_id"] == employee_id and task["required"]
    ]
    completed = [task for task in required if task["status"] == "Completed"]
    blockers = [
        task
        for task in required
        if task["blocking"] and task["status"] != "Completed"
    ]
    actionable_blockers = [
        task for task in blockers if task["status"] in {"Ready", "In progress"}
    ]
    score = round(len(completed) / len(required) * 100) if required else 100
    if not blockers and score == 100:
        designation = "Ready"
    elif blockers:
        designation = "Blocked"
    else:
        designation = "On track"
    return {
        "score": score,
        "designation": designation,
        "required": len(required),
        "completed": len(completed),
        "remaining": len(required) - len(completed),
        "blockers": blockers,
        "actionable_blockers": actionable_blockers,
    }


def employee_by_id(demo: dict[str, Any], employee_id: str) -> dict[str, Any] | None:
    return next(
        (employee for employee in demo["employees"] if employee["id"] == employee_id),
        None,
    )


def task_by_id(demo: dict[str, Any], task_id: str) -> dict[str, Any] | None:
    return next((task for task in demo["tasks"] if task["id"] == task_id), None)


def tasks_for_employee(demo: dict[str, Any], employee_id: str) -> list[dict[str, Any]]:
    return [
        task for task in demo["tasks"] if task["employee_id"] == employee_id
    ]


def is_overdue(task: dict[str, Any]) -> bool:
    return task["status"] != "Completed" and date.fromisoformat(task["due_date"]) < DEMO_TODAY


def days_to_start(employee: dict[str, Any]) -> int:
    return (date.fromisoformat(employee["start_date"]) - DEMO_TODAY).days


def reconcile_dependencies(demo: dict[str, Any]) -> list[dict[str, Any]]:
    """Derive blocked/ready state from completion of task prerequisites."""
    unlocked: list[dict[str, Any]] = []
    all_tasks = {task["id"]: task for task in demo["tasks"]}
    for task in demo["tasks"]:
        if task["status"] == "Completed":
            continue
        dependencies = task.get("depends_on", [])
        waiting = [
            dependency_id
            for dependency_id in dependencies
            if all_tasks.get(dependency_id, {}).get("status") != "Completed"
        ]
        if waiting:
            task["status"] = "Blocked"
        elif task["status"] == "Blocked":
            task["status"] = "Ready"
            unlocked.append(task)
    return unlocked


def complete_task(
    demo: dict[str, Any],
    audit: list[dict[str, Any]],
    task_id: str,
    actor: str | None = None,
) -> list[dict[str, Any]]:
    task = task_by_id(demo, task_id)
    if not task or task["status"] == "Completed":
        return []
    if task["status"] == "Blocked":
        raise ValueError("Complete the prerequisite before this task can be finished.")

    task["status"] = "Completed"
    task["completed_at"] = "2026-07-22 16:20"
    employee = employee_by_id(demo, task["employee_id"])
    audit.insert(
        0,
        {
            "time": "Just now",
            "actor": actor or task["owner"],
            "event": f"Completed {task['title']} for {employee['name'] if employee else 'employee'}",
            "category": "Task completed",
            "entity_id": task["employee_id"],
        },
    )
    unlocked = reconcile_dependencies(demo)
    for unlocked_task in unlocked:
        unlocked_employee = employee_by_id(demo, unlocked_task["employee_id"])
        audit.insert(
            0,
            {
                "time": "Just now",
                "actor": "Catalyst Rules",
                "event": (
                    f"Unlocked {unlocked_task['title']} for "
                    f"{unlocked_employee['name'] if unlocked_employee else 'employee'}"
                ),
                "category": "Dependency cleared",
                "entity_id": unlocked_task["employee_id"],
            },
        )
    return unlocked


def start_task(
    demo: dict[str, Any], audit: list[dict[str, Any]], task_id: str
) -> None:
    task = task_by_id(demo, task_id)
    if not task or task["status"] not in {"Ready", "In progress"}:
        return
    task["status"] = "In progress"
    employee = employee_by_id(demo, task["employee_id"])
    audit.insert(
        0,
        {
            "time": "Just now",
            "actor": task["owner"],
            "event": f"Started {task['title']} for {employee['name'] if employee else 'employee'}",
            "category": "Task started",
            "entity_id": task["employee_id"],
        },
    )


def escalate_task(
    demo: dict[str, Any], audit: list[dict[str, Any]], task_id: str
) -> None:
    task = task_by_id(demo, task_id)
    if not task or task["status"] == "Completed":
        return
    task["escalated"] = True
    employee = employee_by_id(demo, task["employee_id"])
    audit.insert(
        0,
        {
            "time": "Just now",
            "actor": "Jordan Kim",
            "event": (
                f"Escalated {task['title']} for "
                f"{employee['name'] if employee else 'employee'} to {task['owner']}"
            ),
            "category": "Escalation",
            "entity_id": task["employee_id"],
        },
    )


def launch_scenario(
    demo: dict[str, Any], audit: list[dict[str, Any]], scenario_id: str
) -> dict[str, Any]:
    scenario = LAUNCH_SCENARIOS[scenario_id]
    existing = employee_by_id(demo, scenario["id"])
    if existing:
        return existing

    employee = {
        key: copy.deepcopy(value)
        for key, value in scenario.items()
        if key not in {"summary", "template_version", "task_blueprints"}
    }
    demo["employees"].append(employee)

    alias_to_task: dict[str, str] = {}
    start = date.fromisoformat(employee["start_date"])
    for index, blueprint in enumerate(scenario["task_blueprints"], start=1):
        title, department, owner, due_offset, required, blocking, stage, aliases = blueprint
        task_id = f"{scenario_id}-t{index:02d}"
        alias = _blueprint_alias(title)
        alias_to_task[alias] = task_id
        depends_on = [alias_to_task[item] for item in aliases if item in alias_to_task]
        demo["tasks"].append(
            {
                "id": task_id,
                "employee_id": employee["id"],
                "title": title,
                "department": department,
                "owner": owner,
                "due_date": (start + timedelta(days=due_offset)).isoformat(),
                "required": required,
                "blocking": blocking,
                "status": "Blocked" if depends_on else "Ready",
                "stage": stage,
                "completed_at": None,
                "depends_on": depends_on,
                "priority": "Critical" if blocking else "Normal",
                "description": f"Generated from {employee['workflow']} v{scenario['template_version']}.",
                "evidence": "Evidence will be recorded during execution",
                "escalated": False,
            }
        )

    reconcile_dependencies(demo)
    audit.insert(
        0,
        {
            "time": "Just now",
            "actor": "Jordan Kim",
            "event": (
                f"Launched {employee['workflow']} v{scenario['template_version']} "
                f"for {employee['name']}"
            ),
            "category": "Workflow launched",
            "entity_id": employee["id"],
        },
    )
    return employee


def scenario_preview(scenario_id: str) -> list[dict[str, Any]]:
    scenario = LAUNCH_SCENARIOS[scenario_id]
    start = date.fromisoformat(scenario["start_date"])
    preview: list[dict[str, Any]] = []
    for blueprint in scenario["task_blueprints"]:
        title, department, owner, due_offset, required, blocking, stage, aliases = blueprint
        preview.append(
            {
                "title": title,
                "department": department,
                "owner": owner,
                "due_date": (start + timedelta(days=due_offset)).isoformat(),
                "required": required,
                "blocking": blocking,
                "stage": stage,
                "dependencies": len(aliases),
            }
        )
    return preview


def department_workload(demo: dict[str, Any]) -> dict[str, dict[str, int]]:
    workload: dict[str, dict[str, int]] = {}
    for task in demo["tasks"]:
        if task["status"] == "Completed":
            continue
        department = task["department"]
        if department not in workload:
            workload[department] = {"open": 0, "blocked": 0, "overdue": 0}
        workload[department]["open"] += 1
        if task["status"] == "Blocked":
            workload[department]["blocked"] += 1
        if is_overdue(task):
            workload[department]["overdue"] += 1
    return workload


def _blueprint_alias(title: str) -> str:
    lowered = title.lower()
    if "certif" in lowered:
        return "cert"
    if "microsoft" in lowered:
        return "identity"
    if "orientation" in lowered:
        return "orientation"
    return lowered.replace(" ", "-")
