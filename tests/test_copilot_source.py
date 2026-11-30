"""Tests for the events.jsonl state machine behind "Needs you" and "Working now". Synthetic traces only.

  python tests\test_copilot_source.py
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "helpers"))
import copilot_source as cs  # noqa: E402


def ev(t, ts="2026-01-01T10:00:00.000Z", **data):
    return json.dumps({"type": t, "timestamp": ts, "data": data}) + "\n"


class SessionLogTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        cs.STATE_DIR = self.dir.name
        os.makedirs(os.path.join(self.dir.name, "s1"))
        self.path = os.path.join(self.dir.name, "s1", "events.jsonl")
        self.log = cs.SessionLog("s1")

    def tearDown(self):
        self.dir.cleanup()

    def write(self, *lines, mode="a"):
        with open(self.path, mode, encoding="utf-8") as f:
            f.write("".join(lines))
        self.log.refresh()

    def ask(self, cid="c1"):
        return ev("tool.execution_start", toolName="ask_user", toolCallId=cid, arguments={"question": "Which one?", "choices": ["A", "B"]})

    def test_unanswered_question_is_pending_with_its_choices(self):
        self.write(ev("user.message"), ev("assistant.turn_start"), self.ask())
        [p] = self.log.pending()
        self.assertEqual((p["kind"], p["text"], p["choices"]), ("question", "Which one?", ["A", "B"]))

    def test_answer_clears_the_wait(self):
        self.write(ev("assistant.turn_start"), self.ask(), ev("tool.execution_complete", toolCallId="c1"))
        self.assertEqual(self.log.pending(), [])

    def test_resume_or_turn_end_drops_a_stale_wait(self):
        self.write(self.ask("c1"), ev("session.resume"))
        self.assertEqual(self.log.pending(), [])
        self.write(self.ask("c2"), ev("assistant.turn_end"))
        self.assertEqual(self.log.pending(), [])

    def test_plan_and_permission_are_pending_until_completed(self):
        self.write(ev("tool.execution_start", toolName="exit_plan_mode", toolCallId="p1", arguments={"summary": "- step"}),
                   ev("permission.requested", requestId="r1", intention="Run a script"))
        self.assertEqual([p["kind"] for p in self.log.pending()], ["plan", "permission"])
        self.write(ev("permission.completed", requestId="r1"))
        self.assertEqual([p["kind"] for p in self.log.pending()], ["plan"])

    def test_partial_line_waits_for_the_rest(self):
        line = self.ask()
        self.write(line[:20])
        self.assertEqual(self.log.pending(), [])
        self.write(line[20:])
        self.assertEqual(len(self.log.pending()), 1)

    def test_error_is_cleared_by_the_next_turn(self):
        self.write(ev("session.error", message="boom"))
        self.assertEqual(self.log.error["text"], "boom")
        self.write(ev("assistant.turn_start"))
        self.assertIsNone(self.log.error)

    def test_replaced_file_is_read_from_the_start(self):
        self.write(ev("tool.execution_start", toolName="powershell", toolCallId="t1", arguments={"description": "a long running step"}) * 3)
        self.write(self.ask(), mode="w")
        self.assertEqual(len(self.log.pending()), 1)
        self.assertEqual(self.log.doing(), "Thinking")

    def test_doing_shows_the_open_tool_with_a_file_name_not_a_path(self):
        self.write(ev("tool.execution_start", toolName="edit", toolTitle="Editing file", toolCallId="t1",
                      arguments={"path": r"C:\somewhere\deep\styles.css"}))
        self.assertEqual(self.log.doing(), "Editing file: styles.css")


if __name__ == "__main__":
    unittest.main()
