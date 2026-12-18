"""AWS Lambda entry point. Invoked directly by the Node API (not exposed publicly).

Event shape: {"action": "assist" | "brief" | "invitation", "payload": {...}}
"""

from __future__ import annotations

import logging

from huddle_ai.service import handle

logging.getLogger().setLevel(logging.INFO)


def handler(event, _context):
    return handle(str(event.get("action", "")), event.get("payload"))
