"""Data contracts shared with the Node API.

JSON uses camelCase (the API and web app are TypeScript); Python attributes use
snake_case. The canonical example lives in /fixtures/winter-festival.event.json and
is validated by both the Python and the Node test suites.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from .templates import template_ids

Palette = Literal["frost", "ember", "pine", "aurora"]

_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_LOCAL_DT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")

    def dump(self) -> dict:
        return self.model_dump(by_alias=True, mode="json")


# ── Event ────────────────────────────────────────────────────────────────────


class Location(Model):
    id: str = Field(description="Stable kebab-case id, e.g. 'student-center-hall-b'. Never change an existing id.")
    name: str
    address: str = Field(description="Where it is, in words a first-time visitor understands.")
    entrance: str = Field(description="Which entrance or door to use. Empty string if unknown.")
    accessibility: list[str] = Field(description="Step-free routes, ramps, lifts, seating, quiet rooms. Empty if unknown.")
    indoor: bool


class Session(Model):
    id: str = Field(description="Stable kebab-case id. Never change an existing id.")
    title: str
    starts_at: str = Field(description="Local time, format YYYY-MM-DDTHH:MM")
    ends_at: str = Field(description="Local time, format YYYY-MM-DDTHH:MM")
    location_id: str = Field(description="Must be the id of one of the event's locations.")
    description: str
    host: str | None = Field(description="Performer or person running it, or null.")


class Registration(Model):
    enabled: bool
    capacity: int | None = Field(description="Maximum number of guests, or null for no limit.")
    deadline: str | None = Field(description="Local time YYYY-MM-DDTHH:MM, or null.")


class Invitation(Model):
    headline: str = Field(description="Short invitation headline, at most 8 words.")
    message: str = Field(description="One or two warm sentences for the e-invitation card.")
    palette: Palette


class EventDetails(Model):
    title: str
    tagline: str
    description: str
    starts_at: str = Field(description="Local time, format YYYY-MM-DDTHH:MM")
    ends_at: str = Field(description="Local time, format YYYY-MM-DDTHH:MM")
    timezone: str = Field(description="IANA timezone, e.g. Asia/Kolkata")
    host_name: str
    contact_email: str | None
    locations: list[Location]
    sessions: list[Session]
    registration: Registration
    guest_notes: list[str] = Field(description="Practical notes for guests: weather, what to bring, parking.")
    invitation: Invitation

    @model_validator(mode="after")
    def _check_integrity(self) -> "EventDetails":
        problems: list[str] = []
        for value, label in [(self.starts_at, "startsAt"), (self.ends_at, "endsAt")]:
            if not _LOCAL_DT_RE.match(value):
                problems.append(f"{label} '{value}' must use format YYYY-MM-DDTHH:MM")
        location_ids = [loc.id for loc in self.locations]
        for loc in self.locations:
            if not _ID_RE.match(loc.id):
                problems.append(f"location id '{loc.id}' must be kebab-case")
        if len(set(location_ids)) != len(location_ids):
            problems.append("location ids must be unique")
        session_ids = [s.id for s in self.sessions]
        if len(set(session_ids)) != len(session_ids):
            problems.append("session ids must be unique")
        for s in self.sessions:
            if not _ID_RE.match(s.id):
                problems.append(f"session id '{s.id}' must be kebab-case")
            if s.location_id not in location_ids:
                problems.append(f"session '{s.id}' uses unknown locationId '{s.location_id}'")
            for value in (s.starts_at, s.ends_at):
                if not _LOCAL_DT_RE.match(value):
                    problems.append(f"session '{s.id}' time '{value}' must use format YYYY-MM-DDTHH:MM")
            if s.ends_at < s.starts_at:
                problems.append(f"session '{s.id}' ends before it starts")
        if problems:
            raise ValueError("; ".join(problems))
        return self


# ── Conversation ─────────────────────────────────────────────────────────────


class ImagePart(Model):
    """An image shown to the model, e.g. a photo the organizer uploaded (small JPEG thumbnail)."""

    label: str = Field(description="Shown to the model just before the image, e.g. 'Photo m1'")
    format: Literal["jpeg", "png", "webp"] = "jpeg"
    data: str = Field(description="Base64-encoded image bytes", max_length=1_500_000)


class ChatTurn(Model):
    role: Literal["user", "assistant"]
    text: str
    images: list[ImagePart] = Field(default_factory=list)


# ── Assist: create or edit the draft from a chat message ────────────────────


class AssistRequest(Model):
    message: str = Field(min_length=1, max_length=4000)
    event: EventDetails | None = None
    is_published: bool = False
    history: list[ChatTurn] = Field(default_factory=list)
    today: str = Field(description="Organizer's current date, YYYY-MM-DD")


class AssistResult(Model):
    reply: str = Field(description="Short, friendly reply to the organizer (1-3 sentences). Do not repeat the whole event.")
    event: EventDetails | None = Field(
        description="The complete updated event. null only if the message asked for no change (e.g. a question)."
    )
    change_summary: list[str] = Field(description="One short line per change made in this turn. Empty if none.")
    follow_ups: list[str] = Field(description="Up to 3 questions about details still missing. Empty if none.")


# ── Brief: messages for guests and staff about a published change ───────────


class StaffGroup(Model):
    role: str
    count: int
    location_ids: list[str]


class Audience(Model):
    guest_count: int
    accessibility_needs: dict[str, int] = Field(default_factory=dict)
    staff: list[StaffGroup] = Field(default_factory=list)


class BriefRequest(Model):
    before: EventDetails
    after: EventDetails
    changes: list[str] = Field(description="Machine-computed list of what changed")
    audience: Audience


class StaffInstruction(Model):
    role: str = Field(description="Exactly one of the staff roles given in the audience.")
    instruction: str = Field(description="What this role must do now, as direct, specific steps.")


class BriefResult(Model):
    headline: str = Field(description="Under 12 words, e.g. 'Acapella Night moves indoors to Student Center Hall B'")
    guest_message: str = Field(description="2-4 sentences for guests: what changed, where to go, which entrance.")
    accessibility_note: str = Field(description="Step-free route / entrance / seating info at the new place. Empty if not relevant.")
    staff_instructions: list[StaffInstruction]
    critical: bool = Field(description="true if guests could go to the wrong place or time without reading this")


# ── Invitation copy ──────────────────────────────────────────────────────────


class InvitationRequest(Model):
    event: EventDetails
    tone: str = Field(default="warm", max_length=200)


class InvitationResult(Invitation):
    pass


# ── Ask: the helper assistant guests use on an event page or organization portal ──


class OrgInfo(Model):
    name: str
    tagline: str = ""
    about: str = ""
    contact_email: str | None = None
    website: str | None = None


class LatestUpdate(Model):
    headline: str
    guest_message: str
    accessibility_note: str = ""
    at: str


class EventContext(Model):
    slug: str
    details: EventDetails
    last_update: LatestUpdate | None = None
    registration_open: bool = True
    places_left: int | None = None


class AskRequest(Model):
    question: str = Field(min_length=1, max_length=500)
    history: list[ChatTurn] = Field(default_factory=list, max_length=8)
    # "event": a guest on one event's page. "organization": a visitor browsing an organization's portal.
    scope: Literal["event", "organization"]
    organization: OrgInfo | None = None
    events: list[EventContext] = Field(max_length=15)
    now: str = Field(description="Current local time, YYYY-MM-DDTHH:MM")


class AskResult(Model):
    answer: str = Field(
        description="Plain answer for the guest, 1-4 short sentences, using only facts from the event data."
    )
    answered: bool = Field(description="false if the event data does not contain the answer.")
    event_slugs: list[str] = Field(description="Slugs of the events the answer is about. Empty if none.")
    suggestions: list[str] = Field(description="Up to 3 short follow-up questions the guest might ask next.")


# ── Design: compose an aesthetic event site from the organizer's photos and videos ──

# The allowed values come from fixtures/templates.json, so a new template needs no edit here.
Theme = Literal[template_ids()]  # type: ignore[valid-type]
_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


class DesignMedia(Model):
    id: str
    kind: Literal["image", "video"]
    width: int
    height: int
    # JPEG thumbnail of the photo, or a frame from the video.
    image: str = Field(max_length=1_500_000)


class DesignRequest(Model):
    event: EventDetails
    media: list[DesignMedia] = Field(max_length=12)
    style: str = Field(default="", max_length=300, description="The organizer's own words about the look they want")


class DesignBlock(Model):
    type: Literal["media", "prompt"]
    media_id: str | None = Field(default=None, description="For type 'media': one of the media ids")
    caption: str = Field(default="", description="For type 'media': optional short caption, under 12 words")
    label: str = Field(default="", description="For type 'prompt': short heading, e.g. 'Don't miss'")
    text: str = Field(default="", description="For type 'prompt': 1-2 sentences from the event facts")


class AltText(Model):
    media_id: str
    alt_text: str = Field(description="What the image shows, for screen readers, under 20 words")


class DesignResult(Model):
    reply: str = Field(description="1-2 sentences to the organizer about the look you chose and why")
    theme: Theme
    accent: str = Field(description="Accent colour as #rrggbb, taken from the photos")
    hero_media_id: str | None = Field(description="The most striking photo or video, shown large at the top")
    blocks: list[DesignBlock] = Field(description="The gallery: remaining media interleaved with 2-4 prompt cards")
    alt_texts: list[AltText]

    def accent_or(self, default: str) -> str:
        return self.accent if _HEX_RE.match(self.accent or "") else default
