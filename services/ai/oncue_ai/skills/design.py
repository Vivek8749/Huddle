"""Compose the event site (theme, accent colour, hero, gallery) from the organizer's photos and videos."""

from __future__ import annotations

import json

from ..llm import StructuredLLM
from ..prompts import DESIGN_SYSTEM
from ..schemas import AltText, ChatTurn, DesignBlock, DesignRequest, DesignResult, ImagePart

DEFAULT_ACCENT = "#f59e0b"
MAX_PROMPTS = 4


def design(llm: StructuredLLM, request: DesignRequest) -> DesignResult:
    catalogue = [
        {"id": m.id, "kind": m.kind, "orientation": _orientation(m.width, m.height)} for m in request.media
    ]
    text = (
        f"<event>\n{json.dumps(request.event.dump(), ensure_ascii=False)}\n</event>\n"
        f"<media>\n{json.dumps(catalogue)}\n</media>\n"
        f"<style_wish>\n{request.style or 'none given'}\n</style_wish>"
    )
    images = [ImagePart(label=f"Media {m.id} ({m.kind}):", data=m.image) for m in request.media]
    result = llm.generate(
        task="design",
        system=DESIGN_SYSTEM,
        turns=[ChatTurn(role="user", text=text, images=images)],
        output=DesignResult,
        context={"request": request},
    )
    return _tidy(result, request)


def _tidy(result: DesignResult, request: DesignRequest) -> DesignResult:
    """Keep the model honest: real ids only, every media item placed once, sane limits."""
    ids = [m.id for m in request.media]
    known = set(ids)
    hero = result.hero_media_id if result.hero_media_id in known else (ids[0] if ids else None)

    blocks: list[DesignBlock] = []
    placed = {hero} if hero else set()
    prompts = 0
    for block in result.blocks:
        if block.type == "media":
            if block.media_id in known and block.media_id not in placed:
                placed.add(block.media_id)
                blocks.append(DesignBlock(type="media", media_id=block.media_id, caption=block.caption.strip()[:120]))
        elif block.text.strip() and prompts < MAX_PROMPTS:
            prompts += 1
            blocks.append(DesignBlock(type="prompt", label=block.label.strip()[:40] or "Good to know", text=block.text.strip()[:300]))
    blocks += [DesignBlock(type="media", media_id=i) for i in ids if i not in placed]

    alt = {a.media_id: a.alt_text.strip()[:200] for a in result.alt_texts if a.media_id in known}
    result.hero_media_id = hero
    result.blocks = blocks
    result.alt_texts = [AltText(media_id=i, alt_text=alt.get(i, "")) for i in ids]
    result.accent = result.accent_or(DEFAULT_ACCENT).lower()
    return result


def _orientation(width: int, height: int) -> str:
    if width > height * 1.15:
        return "landscape"
    if height > width * 1.15:
        return "portrait"
    return "square"
