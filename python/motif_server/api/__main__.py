"""python -m motif_server.api — uvicorn on 127.0.0.1."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from motif_server.api.app import create_app
from motif_server.api.host import LOOPBACK_HOST, BindHostError
from motif_server.persistence.errors import PersistenceError


def main() -> int:
    host = os.environ.get("MOTIF_HOST", LOOPBACK_HOST)
    raw_port = os.environ.get("MOTIF_PORT", "4781")
    raw_workers = os.environ.get("MOTIF_WORKERS", "2")
    project_root = os.environ.get("MOTIF_PROJECT_ROOT", os.getcwd())
    try:
        port = int(raw_port)
        workers = int(raw_workers)
    except ValueError:
        print("MOTIF_PORT and MOTIF_WORKERS must be integers", file=sys.stderr)
        return 2
    if port <= 0 or port > 65535:
        print(f'Invalid port "{raw_port}". Expected 1-65535.', file=sys.stderr)
        return 2
    try:
        app = create_app(project_root=Path(project_root), host=host, workers=workers)
    except BindHostError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except PersistenceError as exc:
        print(exc.message, file=sys.stderr)
        return 1

    import uvicorn

    uvicorn.run(app, host=LOOPBACK_HOST, port=port, log_level="info")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
