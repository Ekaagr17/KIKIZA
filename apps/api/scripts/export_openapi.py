"""Export the FastAPI OpenAPI 3.1 schema deterministically without a live DB."""

import json
import sys
from pathlib import Path

from praxis_api.core.config import Settings
from praxis_api.main import create_app


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: export_openapi.py <output-path>")

    output_path = Path(sys.argv[1])
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Export with deterministic test settings (never reads local .env secrets).
    settings = Settings(
        _env_file=None,
        praxis_env="development",
        database_url=None,
    )
    app = create_app(settings)
    schema = app.openapi()
    serialized = json.dumps(schema, indent=2, sort_keys=True) + "\n"
    output_path.write_text(serialized, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
