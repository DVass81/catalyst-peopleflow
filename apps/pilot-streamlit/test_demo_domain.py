"""Behavior checks for the synthetic Phase 1 pilot domain."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from demo_domain import (
    complete_task,
    initialize_demo,
    launch_scenario,
    readiness,
    task_by_id,
)


FIXTURE_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "manufacturing-demo.json"


class DemoDomainTests(unittest.TestCase):
    def setUp(self) -> None:
        fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        self.demo, self.audit = initialize_demo(fixture)

    def test_ava_readiness_explains_direct_and_dependency_risk(self) -> None:
        state = readiness(self.demo, "emp-ava")

        self.assertEqual(state["score"], 29)
        self.assertEqual(len(state["blockers"]), 3)
        self.assertEqual(len(state["actionable_blockers"]), 2)
        self.assertEqual(state["designation"], "Blocked")

    def test_completing_prerequisite_unlocks_orientation(self) -> None:
        unlocked = complete_task(self.demo, self.audit, "t03")

        self.assertEqual([task["id"] for task in unlocked], ["t06"])
        self.assertEqual(task_by_id(self.demo, "t06")["status"], "Ready")
        self.assertEqual(readiness(self.demo, "emp-ava")["score"], 43)
        self.assertEqual(self.audit[0]["category"], "Dependency cleared")

    def test_blocked_task_cannot_complete_before_prerequisite(self) -> None:
        with self.assertRaises(ValueError):
            complete_task(self.demo, self.audit, "t14")

        complete_task(self.demo, self.audit, "t13")
        self.assertEqual(task_by_id(self.demo, "t14")["status"], "Ready")

    def test_launch_is_idempotent_within_the_demo_session(self) -> None:
        first = launch_scenario(self.demo, self.audit, "riley")
        second = launch_scenario(self.demo, self.audit, "riley")

        self.assertEqual(first["id"], second["id"])
        self.assertEqual(
            sum(employee["id"] == "emp-riley" for employee in self.demo["employees"]),
            1,
        )
        self.assertEqual(
            sum(task["employee_id"] == "emp-riley" for task in self.demo["tasks"]),
            7,
        )


if __name__ == "__main__":
    unittest.main()
