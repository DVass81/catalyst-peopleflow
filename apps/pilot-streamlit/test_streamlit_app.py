"""Streamlit interaction smoke tests for the Phase 1 pilot."""

from __future__ import annotations

import unittest
from pathlib import Path

from streamlit.testing.v1 import AppTest


APP_PATH = Path(__file__).with_name("streamlit_app.py")


class StreamlitPilotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.app = AppTest.from_file(str(APP_PATH)).run(timeout=30)
        self.assertEqual(len(self.app.exception), 0)

    def navigate(self, page: str) -> None:
        self.app.sidebar.radio[0].set_value(page).run(timeout=30)
        self.assertEqual(len(self.app.exception), 0)

    def button(self, label: str):
        return next(button for button in self.app.button if button.label == label)

    def test_all_primary_workspaces_render(self) -> None:
        expected_titles = {
            "Command center": "Day One command center",
            "Recruiting intelligence": "Recruiting evidence command center",
            "People": "Onboarding dossier",
            "Task cockpit": "Task cockpit",
            "Launch center": "Launch center",
            "Workflow studio": "Workflow studio",
            "Trust center": "Trust center",
        }

        for page, title in expected_titles.items():
            with self.subTest(page=page):
                self.navigate(page)
                self.assertIn(title, [element.value for element in self.app.title])

    def test_completing_certification_unlocks_orientation(self) -> None:
        self.navigate("Task cockpit")
        self.button("Complete").click().run(timeout=30)

        tasks = {
            task["id"]: task
            for task in self.app.session_state["demo"]["tasks"]
        }
        self.assertEqual(tasks["t03"]["status"], "Completed")
        self.assertEqual(tasks["t06"]["status"], "Ready")
        self.assertEqual(len(self.app.exception), 0)

    def test_recruiting_review_is_human_confirmed(self) -> None:
        self.navigate("Recruiting intelligence")
        self.button("Confirm cited evidence").click().run(timeout=30)

        reviews = self.app.session_state["recruiting_reviews"]
        self.assertEqual(reviews["ava-certification"], "Confirmed")
        self.assertEqual(len(self.app.exception), 0)

    def test_launch_center_creates_synthetic_employee_once(self) -> None:
        self.navigate("Launch center")
        self.button("Launch synthetic onboarding").click().run(timeout=30)

        employees = self.app.session_state["demo"]["employees"]
        tasks = self.app.session_state["demo"]["tasks"]
        self.assertEqual(
            sum(employee["id"] == "emp-riley" for employee in employees),
            1,
        )
        self.assertEqual(
            sum(task["employee_id"] == "emp-riley" for task in tasks),
            7,
        )
        self.assertEqual(len(self.app.exception), 0)


if __name__ == "__main__":
    unittest.main()
