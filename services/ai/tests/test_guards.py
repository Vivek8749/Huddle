import pytest

from huddle_ai.grounding import organizer_text
from huddle_ai.guards import apply_guards
from huddle_ai.schemas import AssistResult


def result_for(event, summary=("changed",), reply="Done."):
    return AssistResult(reply=reply, event=event, change_summary=list(summary), follow_ups=[])


def guard(festival, message, mutate, today="2026-12-19"):
    new = festival.model_copy(deep=True)
    mutate(new)
    said = organizer_text(message, [], festival)
    return apply_guards(result_for(new), festival, message, said, today)


def test_relative_shift_is_allowed(festival):
    def mutate(e):
        e.starts_at = e.starts_at[:11] + "17:30"
    out = guard(festival, "Move the start time 30 minutes later.", mutate)
    assert out.event.starts_at.endswith("17:30")


def test_time_change_without_any_time_cue_is_undone(festival):
    old = festival.starts_at

    def mutate(e):
        e.starts_at = e.starts_at[:11] + "09:00"
    out = guard(festival, "Update the schedule please.", mutate)
    assert out.event is None  # nothing left to publish
    assert "What date and time" in out.follow_ups[0] and old


def test_session_pushed_outside_event_hours_is_flagged(festival):
    def mutate(e):
        e.starts_at = e.sessions[0].starts_at[:11] + "23:30"
    out = guard(festival, "Start the event 3 hours later.", mutate)
    assert "outside" in out.reply and out.follow_ups


def test_made_up_capacity_is_undone(festival):
    def mutate(e):
        e.registration.capacity = 150
    out = guard(festival, "Make registration smaller.", mutate)
    assert out.event is None and out.follow_ups[0].startswith("How many guests")


def test_stated_capacity_is_kept(festival):
    def mutate(e):
        e.registration.capacity = 75
    assert guard(festival, "Cap it at 75.", mutate).event.registration.capacity == 75


def test_unstated_contact_email_is_undone(festival):
    def mutate(e):
        e.contact_email = "invented@example.com"
    assert guard(festival, "Add a contact.", mutate).event is None


def test_stated_contact_email_is_kept(festival):
    def mutate(e):
        e.contact_email = "team@example.com"
    assert guard(festival, "Contact is team@example.com", mutate).event.contact_email == "team@example.com"


def test_invented_entrance_and_accessibility_are_removed(festival):
    def mutate(e):
        loc = e.locations[0]
        loc.entrance = "Gate 9 by the fountain"
        loc.accessibility = [*loc.accessibility, "Wheelchair lift at the north door"]
    out = guard(festival, "Tell guests about access.", mutate)
    assert out.event is None
    assert any("entrance" in q.lower() for q in out.follow_ups)


def test_stated_entrance_is_kept(festival):
    def mutate(e):
        e.locations[0].entrance = "Gate 9"
    out = guard(festival, "Use Gate 9 for the first venue.", mutate)
    assert out.event.locations[0].entrance == "Gate 9"


def test_sessions_are_not_dropped_without_a_request(festival):
    def mutate(e):
        e.sessions.pop()
    out = guard(festival, "Make the page friendlier.", mutate)
    assert out.event is None  # restored, so unchanged


def test_removal_request_is_respected(festival):
    def mutate(e):
        e.sessions.pop()
    out = guard(festival, "Remove the last session.", mutate)
    assert len(out.event.sessions) == len(festival.sessions) - 1


@pytest.mark.parametrize(("message", "asks"), [("Start at 7 tonight", True), ("Start at 7 pm tonight", False),
                                                ("Start at 19:00", False), ("Book at 7 tables", False),
                                                ("Close registration by 12 Dec", False), ("Run it from 10 to 14 Dec", False),
                                                ("Close it by 12th December", False), ("Run it from 5 to 8 PM", False),
                                                ("Start at 7 in the evening", False), ("Start at 7", True)])
def test_bare_hour_asks_for_am_or_pm(festival, message, asks):
    out = guard(festival, message, lambda e: None)
    assert any("AM or" in q for q in (out.follow_ups if out.event else out.follow_ups)) is asks


def test_past_start_date_is_questioned(festival):
    def mutate(e):
        e.starts_at = "2020-01-01T10:00"
        e.ends_at = "2020-01-01T12:00"
        for s in e.sessions:
            s.starts_at, s.ends_at = "2020-01-01T10:30", "2020-01-01T11:00"
    out = guard(festival, "Make it January 1 at 10:00 for 2 hours", mutate)
    assert "before today" in out.reply


def test_new_event_without_date_or_time_asks(festival):
    event = festival.model_copy(deep=True)
    event.contact_email, event.registration.capacity = None, None
    result = apply_guards(result_for(event), None, "Plan a winter festival", "Plan a winter festival", "2026-12-19")
    assert any("date" in q for q in result.follow_ups) and any("time" in q for q in result.follow_ups)


def test_invented_guest_notes_are_removed(festival):
    out = guard(festival, "Add a note about parking and accessibility.",
                lambda e: e.guest_notes.extend(["Parking available on site.", "Step-free access is available."]))
    assert out.event is None and "guest note" in out.follow_ups[0]


def test_guest_note_from_the_organizer_is_kept(festival):
    out = guard(festival, "Add a note: bring a warm jacket.", lambda e: e.guest_notes.append("Bring a warm jacket."))
    assert "Bring a warm jacket." in out.event.guest_notes


def test_short_answer_uses_the_previous_message(festival):
    new = festival.model_copy(deep=True)
    new.sessions[0].starts_at = new.sessions[0].starts_at[:11] + "05:00"
    new.sessions[0].ends_at = new.sessions[0].ends_at[:11] + "06:00"
    said = organizer_text("AM", [], festival)
    out = apply_guards(result_for(new), festival, "AM", said, "2026-12-19", previous="Move it to 5 at night")
    assert out.event.sessions[0].starts_at.endswith("05:00")


def test_typo_ampm_counts_as_a_time(festival):
    new = festival.model_copy(deep=True)
    new.sessions[0].starts_at = new.sessions[0].starts_at[:11] + "17:00"
    new.sessions[0].ends_at = new.sessions[0].ends_at[:11] + "18:00"
    out = guard(festival, "Move acapella to 5APM.", lambda e: None)
    said = organizer_text("Move it to 5APM", [], festival)
    out = apply_guards(result_for(new), festival, "Move it to 5APM", said, "2026-12-19")
    assert out.event.sessions[0].starts_at.endswith("17:00")


def test_reply_does_not_claim_a_reverted_change(festival):
    out = guard(festival, "Update the schedule please.", lambda e: setattr(e, "starts_at", e.starts_at[:11] + "09:00"),)
    assert "updated" not in out.reply.lower()


@pytest.mark.parametrize(("message", "removed"), [
    ("Take out the lantern walk", True), ("Take the lantern walk out", True), ("Get rid of the lantern walk", True),
    ("The lantern walk isn't happening", True), ("We're not doing the lantern walk anymore", True),
    ("Remove the lantern walk", True), ("Make the description warmer", False),
])
def test_a_session_goes_only_when_asked(festival, message, removed):
    def mutate(e):
        e.sessions = [s for s in e.sessions if s.id != "lantern-walk"]
        e.tagline = "Warmer"
    out = guard(festival, message, mutate)
    assert ("lantern-walk" not in [s.id for s in out.event.sessions]) is removed


def test_the_guards_question_comes_before_the_models(festival):
    new = festival.model_copy(deep=True)
    new.registration.capacity = 150
    new.tagline = "Hi"
    result = AssistResult(reply="Done.", event=new, change_summary=[], follow_ups=["a?", "b?", "c?"])
    message = "Make it smaller"
    out = apply_guards(result, festival, message, organizer_text(message, [], festival), "2026-12-19")
    assert out.follow_ups[0].startswith("How many guests") and len(out.follow_ups) == 3
