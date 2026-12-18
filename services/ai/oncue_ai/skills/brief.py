"""Draft the guest notice and per-role staff instructions for a published change."""

from __future__ import annotations

import json

from ..llm import StructuredLLM
from ..prompts import BRIEF_SYSTEM
from ..schemas import BriefRequest, BriefResult, ChatTurn, StaffInstruction


def brief(llm: StructuredLLM, request: BriefRequest) -> BriefResult:
    prompt = (
        "<changes>\n" + "\n".join(f"- {c}" for c in request.changes) + "\n</changes>\n"
        f"<audience>\n{json.dumps(request.audience.dump(), ensure_ascii=False)}\n</audience>\n"
        f"<event_before>\n{json.dumps(request.before.dump(), ensure_ascii=False)}\n</event_before>\n"
        f"<event_after>\n{json.dumps(request.after.dump(), ensure_ascii=False)}\n</event_after>"
    )
    result = llm.generate(
        task="brief",
        system=BRIEF_SYSTEM,
        turns=[ChatTurn(role="user", text=prompt)],
        output=BriefResult,
        context={"request": request},
    )
    result.staff_instructions = _one_per_role(result, [group.role for group in request.audience.staff])
    return result


def _one_per_role(result: BriefResult, roles: list[str]) -> list[StaffInstruction]:
    """Every staff role gets exactly one instruction, even if the model skipped or invented one."""
    by_role = {item.role.strip().lower(): item for item in result.staff_instructions}
    return [
        StaffInstruction(
            role=role,
            instruction=(
                by_role[role.lower()].instruction
                if role.lower() in by_role
                else f"Read the update ({result.headline}) and help guests find the right place."
            ),
        )
        for role in dict.fromkeys(roles)
    ]
