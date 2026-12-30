"""Vercel Python ASGI entrypoint exporting the FastAPI ``app`` instance."""

import sys
from pathlib import Path

_SRC = str(Path(__file__).resolve().parent / "src")
if _SRC not in sys.path:
    sys.path.insert(0, _SRC)

from kikiza_api.main import app  # noqa: E402, F401
