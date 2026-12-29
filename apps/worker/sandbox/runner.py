"""Sandbox container entrypoint reading a single JSON job from stdin.

SECURITY SEPARATION (F-06 fix — ZERO JSON envelope on stdout/stderr):
- Container FD 1 (stdout) is 100% RAW untrusted student stdout.
- Container FD 2 (stderr) is 100% RAW untrusted student stderr.
- Authoritative execution status, exit code, stdout/stderr bytes, truncation flags,
  timeout, OOM, and duration are determined OUTSIDE the container by the coordinator
  using OS pipes, container exit status, and external watchdogs.
- In mode="trace", optional visualization-only trace JSON is written to the separate
  ephemeral volume at /praxis-trace/trace.json and ALWAYS treated as untrusted data.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import pathlib
import sys

# Python -I (isolated mode) omits the script dir from sys.path; explicitly add
# only our read-only sandbox directory so sibling tracer.py loads safely.
_SCRIPT_DIR = str(pathlib.Path(__file__).resolve().parent)
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from tracer import ExecutionTracer, TraceLimits  # noqa: E402

TRACE_OUTPUT_PATH = pathlib.Path("/praxis-trace/trace.json")
MAX_DELTA_BUF_BYTES = 64 * 1024


class _TeeWriter(io.TextIOBase):
    """Forwards writes straight to real stdout while keeping a bounded copy for trace deltas."""

    def __init__(self, downstream: io.TextIOBase, max_bytes: int) -> None:
        self._downstream = downstream
        self._max_bytes = max_bytes
        self._chunks: list[str] = []
        self._byte_count = 0

    def write(self, s: str) -> int:
        if not s:
            return 0
        self._downstream.write(s)
        self._downstream.flush()
        if self._byte_count < self._max_bytes:
            encoded = s.encode("utf-8", errors="replace")
            remaining = self._max_bytes - self._byte_count
            clipped = encoded[:remaining].decode("utf-8", errors="ignore")
            self._chunks.append(clipped)
            self._byte_count += len(clipped.encode("utf-8"))
        return len(s)

    def flush(self) -> None:
        self._downstream.flush()

    def getvalue(self) -> str:
        return "".join(self._chunks)


def _close_raw_stdin() -> None:
    """Point OS FD 0 at /dev/null so student code cannot re-read job JSON via os.read(0, ...)."""
    with contextlib.suppress(OSError):
        devnull_fd = os.open("/dev/null", os.O_RDONLY)
        try:
            os.dup2(devnull_fd, 0)
        finally:
            os.close(devnull_fd)


def _write_trace_file(payload: dict[str, object]) -> None:
    """Write visualization-only trace JSON to the dedicated ephemeral trace volume."""
    data = json.dumps(payload, allow_nan=False, separators=(",", ":")).encode("utf-8")
    if len(data) > 512 * 1024 + 4096:
        data = json.dumps(
            {
                "trace_schema_version": 1,
                "language": "python",
                "status": "trace_truncated",
                "truncated": True,
                "truncation_reason": "trace_truncated",
                "step_count": 0,
                "steps": [],
                "error": None,
            }
        ).encode("utf-8")
    tmp_path = TRACE_OUTPUT_PATH.with_suffix(".tmp")
    with open(tmp_path, "wb") as fh:
        fh.write(data)
    os.replace(tmp_path, TRACE_OUTPUT_PATH)


def main() -> None:
    # 320 KiB accommodates JSON-escaped 32 KiB source_code + 16 KiB stdin_text while bounded.
    raw_request = sys.stdin.read(320 * 1024)
    _close_raw_stdin()

    try:
        req = json.loads(raw_request)
    except Exception:
        sys.stderr.write("Invalid job JSON payload\n")
        sys.stderr.flush()
        raise SystemExit(2) from None

    if not isinstance(req, dict):
        sys.stderr.write("Invalid job payload type\n")
        sys.stderr.flush()
        raise SystemExit(2)

    source_raw = req.get("source_code", "")
    stdin_raw = req.get("stdin_text", "")
    mode_raw = req.get("mode", "run")
    lang_raw = req.get("language", "python")
    if (
        type(source_raw) is not str
        or type(stdin_raw) is not str
        or type(mode_raw) is not str
        or type(lang_raw) is not str
    ):
        sys.stderr.write("Invalid job field type\n")
        sys.stderr.flush()
        raise SystemExit(2)

    if lang_raw not in ("python", "c", "java"):
        sys.stderr.write(f"Unsupported language: {lang_raw}\n")
        sys.stderr.flush()
        raise SystemExit(2)

    capture_trace = mode_raw == "trace"
    limits_raw = req.get("limits") if isinstance(req.get("limits"), dict) else {}

    if lang_raw == "c":
        from c_tracer import CTraceLimits, run_c_source

        c_limits = CTraceLimits(
            max_steps=max(1, min(int(limits_raw.get("max_steps", 500)), 500)),
            max_trace_bytes=max(
                1024, min(int(limits_raw.get("max_trace_bytes", 512 * 1024)), 512 * 1024)
            ),
            max_wall_seconds=max(0.2, min(float(limits_raw.get("max_wall_seconds", 3.0)), 4.0)),
        )
        trace_payload, out_str, err_str, exit_code = run_c_source(
            source_raw, stdin_raw, capture_trace=capture_trace, limits=c_limits
        )
        if out_str:
            sys.stdout.write(out_str)
            sys.stdout.flush()
        if err_str:
            sys.stderr.write(err_str)
            sys.stderr.flush()
        if capture_trace:
            with contextlib.suppress(OSError, TypeError, ValueError):
                _write_trace_file(trace_payload)
        if exit_code != 0:
            raise SystemExit(exit_code)
        return

    if lang_raw == "java":
        from java_tracer import JavaTraceLimits, run_java_source

        j_limits = JavaTraceLimits(
            max_steps=max(1, min(int(limits_raw.get("max_steps", 500)), 500)),
            max_trace_bytes=max(
                1024, min(int(limits_raw.get("max_trace_bytes", 512 * 1024)), 512 * 1024)
            ),
            max_wall_seconds=max(0.5, min(float(limits_raw.get("max_wall_seconds", 4.0)), 5.0)),
        )
        trace_payload, out_str, err_str, exit_code = run_java_source(
            source_raw, stdin_raw, capture_trace=capture_trace, limits=j_limits
        )
        if out_str:
            sys.stdout.write(out_str)
            sys.stdout.flush()
        if err_str:
            sys.stderr.write(err_str)
            sys.stderr.flush()
        if capture_trace:
            with contextlib.suppress(OSError, TypeError, ValueError):
                _write_trace_file(trace_payload)
        if exit_code != 0:
            raise SystemExit(exit_code)
        return

    limits = TraceLimits(
        max_steps=max(1, min(int(limits_raw.get("max_steps", 500)), 500)),
        max_trace_bytes=max(
            1024, min(int(limits_raw.get("max_trace_bytes", 512 * 1024)), 512 * 1024)
        ),
        max_wall_seconds=max(0.1, min(float(limits_raw.get("max_wall_seconds", 2.5)), 2.5)),
    )

    # Supply ONLY the raw student stdin_text on sys.stdin.
    sys.stdin = io.StringIO(stdin_raw)

    real_stdout = sys.stdout
    tee_stdout = _TeeWriter(real_stdout, MAX_DELTA_BUF_BYTES) if capture_trace else None
    if tee_stdout is not None:
        sys.stdout = tee_stdout

    tracer = ExecutionTracer(
        limits=limits,
        stdout_getter=tee_stdout.getvalue if tee_stdout is not None else None,
    )
    try:
        result = tracer.run_source(source_raw, capture_trace=capture_trace)
    except Exception as exc:
        sys.stderr.write(f"Tracer error: {type(exc).__name__}\n")
        sys.stderr.flush()
        raise SystemExit(3) from None
    finally:
        sys.stdout = real_stdout
        with contextlib.suppress(OSError, ValueError):
            real_stdout.flush()
            sys.stderr.flush()

    if capture_trace:
        with contextlib.suppress(OSError, TypeError, ValueError):
            _write_trace_file(result)

    status = str(result.get("status", "failed"))
    if status == "failed":
        err = result.get("error")
        if isinstance(err, dict):
            err_type = str(err.get("type", "Error"))
            err_msg = str(err.get("message", ""))
            err_line = err.get("line", 1)
            sys.stderr.write(f"{err_type} (line {err_line}): {err_msg}\n")
            sys.stderr.flush()
        raise SystemExit(1)
    if status == "timed_out":
        raise SystemExit(124)


if __name__ == "__main__":
    main()
