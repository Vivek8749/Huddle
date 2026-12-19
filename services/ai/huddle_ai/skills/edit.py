"""Bounded draft tools for local models. Validate a complete plan on a copy before saving."""
from __future__ import annotations

import json
from datetime import datetime
from typing import Literal

from pydantic import Field, PrivateAttr, ValidationInfo, model_validator

from ..schemas import AssistResult, EventDetails, Model

EDIT_SYSTEM = """You edit a private event draft. Return only the tools necessary for the latest organizer request.
For questions or ambiguous requests, answer or ask for clarification with no actions.
Never publish, send messages or claim to do so. Preserve unrelated fields. Do not invent facts.
Copy requested names exactly, without keeping a previous year or suffix.
Use set with a camelCase path and a string value. Examples: title, startsAt, registration.capacity,
registration.enabled, registration.deadline, sessions.opening.title, locations.hall-b.entrance.
Use existing kebab-case ids, never array indexes. For moves set sessions.<id>.locationId.
Use local YYYY-MM-DDTHH:MM times. Use "null" to clear a nullable field.
Use append for guestNotes with one plain note, or remove with the exact note as value.
For a new location or session use add with path locations or sessions and value a JSON object encoded
as a string. Include id, name for a location. For sessions include only id, title, startsAt, endsAt and locationId unless the organizer provides extra details.
Copy session titles exactly as supplied. Never invent subtitles, performers, hosts or descriptions.
Use remove with path sessions or locations and value the existing id only when explicitly requested.
For accessibility use a JSON array of strings. Use only organizer-provided venue names.
Summarize the changes briefly in reply. Ask for missing facts in followUps."""


class Action(Model):
    tool: Literal["set", "append", "add", "remove"]
    path: str
    value: str


def apply_action(draft: dict, action: Action, message: str) -> None:
    path, value, tool = action.path, action.value, action.tool
    if path == "guestNotes" and tool in ("append", "remove"):
        if tool == "append":
            draft[path].append(value)
        else:
            draft[path].remove(value)
        return
    if path in ("sessions", "locations") and tool in ("add", "remove"):
        if tool == "remove":
            row = next((item for item in draft[path] if item["id"] == value), None)
            if row is None:
                raise ValueError("Unknown id")
            draft[path].remove(row)
        else:
            row = json.loads(value)
            if not isinstance(row, dict):
                raise ValueError("add requires an object")
            defaults = (dict(description="", host=None) if path == "sessions" else
                        dict(address="", entrance="", accessibility=[], indoor=False))
            if path == "sessions":
                title = row.get("title")
                if isinstance(title, str) and title.lower() not in message:
                    original = title.split(":", 1)[0].strip()
                    if original.lower() in message:
                        row["title"] = original
                for field in ("description", "host"):
                    if row.get(field) and str(row[field]).lower() not in message:
                        row.pop(field)
            else:
                for field in ("address", "entrance"):
                    if row.get(field) and str(row[field]).lower() not in message:
                        row.pop(field)
            draft[path].append({**defaults, **row})
        return
    if tool != "set":
        raise ValueError("Unsupported action for this path")
    parts = path.split(".")
    target = draft
    if len(parts) == 3 and parts[0] in ("sessions", "locations"):
        target = next((item for item in draft[parts[0]] if item["id"] == parts[1]), {})
    elif len(parts) == 2 and parts[0] == "registration":
        target = draft["registration"]
    elif len(parts) != 1:
        raise ValueError("Use an event field, registration field or session/location id")
    key = parts[-1]
    if key not in target or key == "id" or isinstance(target[key], (dict, list)) and key != "accessibility":
        raise ValueError(f"Invalid field or id: {path}")
    if key == "accessibility":
        target[key] = json.loads(value)
    elif value == "null" and key in ("contactEmail", "capacity", "deadline", "host"):
        target[key] = None
    else:
        target[key] = value


def check_dates(event: EventDetails) -> None:
    for entry in [event, *event.sessions]:
        if datetime.fromisoformat(entry.ends_at) < datetime.fromisoformat(entry.starts_at):
            raise ValueError("End precedes start")
    if event.registration.deadline:
        datetime.strptime(event.registration.deadline, "%Y-%m-%dT%H:%M")


class LocalDraft(AssistResult):
    @model_validator(mode="after")
    def validate_creation(self, info: ValidationInfo) -> "LocalDraft":
        if self.event:
            check_dates(self.event)
            message = info.context["message"].lower()
            if self.event.host_name.lower() not in message:
                self.event.host_name = ""
            if not self.event.contact_email or self.event.contact_email.lower() not in message:
                self.event.contact_email = None
        return self


class EditPlan(Model):
    actions: list[Action] = Field(max_length=30)
    reply: str
    follow_ups: list[str]
    _draft: EventDetails | None = PrivateAttr(default=None)

    @model_validator(mode="after")
    def execute(self, info: ValidationInfo) -> "EditPlan":
        if self.actions:
            draft = info.context["event"].dump()
            message = info.context.get("message", "").lower()
            for action in self.actions:
                apply_action(draft, action, message)
            self._draft = EventDetails.model_validate(draft)
            check_dates(self._draft)
        return self

    @property
    def draft(self) -> EventDetails | None:
        return self._draft
