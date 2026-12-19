"""Local HTTP server for the AI service (development only).

    AI_PROVIDER=stub .venv/bin/uvicorn dev_server:app --port 8788

The Node API calls POST /v1/{action} with the same payload it would send to Lambda.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from huddle_ai.config import get_settings
from huddle_ai.service import handle

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

app = FastAPI(title="Huddle AI (dev)")


@app.get("/health")
def health() -> dict:
    settings = get_settings()
    return {"ok": True, "provider": settings.provider, "model": settings.model_id}


@app.post("/v1/{action}")
async def run(action: str, request: Request) -> JSONResponse:
    try:
        payload = await request.json()
    except ValueError:
        payload = None
    result = await run_in_threadpool(handle, action, payload)
    return JSONResponse(result, status_code=result["status"])
