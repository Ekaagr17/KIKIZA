"""Runtime helpers for cross-platform event-loop compatibility."""

import asyncio
import sys


def create_event_loop() -> asyncio.AbstractEventLoop:
    """Return a SelectorEventLoop on Windows for psycopg v3 async compatibility.

    Python 3.14 on Windows defaults to ProactorEventLoop, which psycopg v3 async
    rejects because it lacks add_reader/add_writer support. Passing this factory
    via ``uvicorn --loop praxis_api.core.runtime:create_event_loop`` avoids the
    deprecated ``asyncio.set_event_loop_policy`` API and works with ``--reload``.
    """
    if sys.platform == "win32":
        return asyncio.SelectorEventLoop()
    return asyncio.new_event_loop()
