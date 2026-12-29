"""Bounded Java 21 compiler & JDI (``com.sun.jdi``) execution tracer.

SECURITY NOTE:
- Must ONLY run inside an isolated disposable sandbox container (never on a host process).
- Emits ``trace_schema_version: 1`` JSON compatible with ``apps/web/src/lib/trace-replay.ts``.
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from typing import Any

TRACE_SCHEMA_VERSION = 1
_PUBLIC_CLASS_RE = re.compile(r"\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)")
_ANY_CLASS_RE = re.compile(r"\bclass\s+([A-Za-z_][A-Za-z0-9_]*)")
_JAVAC_ERR_RE = re.compile(r"\.java:(\d+):\s*error:\s*(.+)")
_SAFE_CLASS_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
_JDI_CLASSES_DIR = pathlib.Path(__file__).resolve().parent / "jdi"


@dataclass(slots=True)
class JavaTraceLimits:
    max_steps: int = 500
    max_trace_bytes: int = 512 * 1024
    max_wall_seconds: float = 4.0
    compile_timeout_seconds: float = 5.0
    max_output_bytes: int = 64 * 1024


def _work_dir() -> tuple[pathlib.Path, bool]:
    base = pathlib.Path("/work")
    if base.is_dir() and os.access(base, os.W_OK):
        return base, False
    return pathlib.Path(tempfile.mkdtemp(prefix="praxis-java-")), True


def detect_java_main_class(source_code: str) -> str:
    m = _PUBLIC_CLASS_RE.search(source_code)
    if m and _SAFE_CLASS_RE.fullmatch(m.group(1)):
        return m.group(1)

    # Walk each top-level class body using brace depth so we never match across classes.
    main_sig = re.compile(r"\bpublic\s+static\s+void\s+main\s*\(")
    for match in _ANY_CLASS_RE.finditer(source_code):
        cls_name = match.group(1)
        if not _SAFE_CLASS_RE.fullmatch(cls_name):
            continue
        brace_start = source_code.find("{", match.end())
        if brace_start == -1:
            continue
        depth = 0
        body_end = len(source_code)
        for idx in range(brace_start, len(source_code)):
            ch = source_code[idx]
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    body_end = idx
                    break
        if main_sig.search(source_code[brace_start : body_end + 1]):
            return cls_name

    m_any = _ANY_CLASS_RE.search(source_code)
    if m_any and _SAFE_CLASS_RE.fullmatch(m_any.group(1)):
        return m_any.group(1)
    return "Main"


def _parse_compile_error(stderr: str) -> dict[str, Any]:
    match = _JAVAC_ERR_RE.search(stderr)
    if match:
        return {
            "type": "CompileError",
            "message": match.group(2).strip()[:240],
            "line": max(1, int(match.group(1))),
        }
    first_line = (stderr.strip().splitlines() or ["Java compilation failed"])[0]
    return {"type": "CompileError", "message": first_line[:240], "line": 1}


def _build_empty_trace(status: str, error: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "trace_schema_version": TRACE_SCHEMA_VERSION,
        "language": "java",
        "status": status,
        "truncated": False,
        "truncation_reason": None,
        "step_count": 0,
        "steps": [],
        "error": error,
    }


def run_java_source(
    source_code: str,
    stdin_text: str,
    *,
    capture_trace: bool,
    limits: JavaTraceLimits | None = None,
) -> tuple[dict[str, Any], str, str, int]:
    """Compile and run/trace Java source strictly inside the sandbox container."""
    lim = limits or JavaTraceLimits()
    javac_bin = shutil.which("javac")
    java_bin = shutil.which("java")
    if javac_bin is None or java_bin is None:
        msg = "Java toolchain (javac/java) is not installed in this sandbox image."
        return (
            _build_empty_trace(
                "sandbox_error", {"type": "ToolchainUnavailable", "message": msg, "line": 1}
            ),
            "",
            msg + "\n",
            3,
        )

    main_class = detect_java_main_class(source_code)
    work, cleanup_dir = _work_dir()
    src_path = work / f"{main_class}.java"
    stdin_path = work / "stdin.txt"
    stdout_path = work / "stdout.txt"
    trace_out = work / "trace.json"

    try:
        src_path.write_text(source_code, encoding="utf-8")
        stdin_path.write_text(stdin_text, encoding="utf-8")
        stdout_path.write_bytes(b"")

        try:
            comp = subprocess.run(  # noqa: S603
                [javac_bin, "-g", "-J-Xmx128m", "-d", str(work), str(src_path)],
                capture_output=True,
                text=True,
                timeout=lim.compile_timeout_seconds,
                check=False,
            )
        except subprocess.TimeoutExpired:
            err = {"type": "CompileTimeout", "message": "Java compilation timed out.", "line": 1}
            return _build_empty_trace("timed_out", err), "", "Compilation timed out.\n", 124

        if comp.returncode != 0:
            err = _parse_compile_error(comp.stderr)
            return _build_empty_trace("failed", err), "", comp.stderr[: lim.max_output_bytes], 1

        jdi_ready = (_JDI_CLASSES_DIR / "PraxisJdiTracer.class").is_file()
        if capture_trace and jdi_ready:
            try:
                proc = subprocess.run(  # noqa: S603
                    [
                        java_bin,
                        "-Xmx128m",
                        "-XX:+UseSerialGC",
                        "-cp",
                        str(_JDI_CLASSES_DIR),
                        "PraxisJdiTracer",
                        str(work),
                        main_class,
                        str(trace_out),
                        str(stdin_path),
                        str(stdout_path),
                        str(lim.max_steps),
                        str(int(lim.max_wall_seconds * 1000)),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=lim.max_wall_seconds + 3.0,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                err = {
                    "type": "TimeoutError",
                    "message": "Java JDI trace exceeded wall-clock limit.",
                    "line": 1,
                }
                out_text = stdout_path.read_text(encoding="utf-8", errors="replace")[
                    : lim.max_output_bytes
                ]
                return _build_empty_trace("timed_out", err), out_text, "Execution timed out.\n", 124

            out_text = stdout_path.read_text(encoding="utf-8", errors="replace")[
                : lim.max_output_bytes
            ]
            if trace_out.is_file():
                with contextlib.suppress(OSError, json.JSONDecodeError, ValueError):
                    trace_data = json.loads(trace_out.read_text(encoding="utf-8"))
                    if isinstance(trace_data, dict):
                        st = str(trace_data.get("status", "succeeded"))
                        code = 0 if st == "succeeded" else (124 if st == "timed_out" else 1)
                        return trace_data, out_text, proc.stderr[: lim.max_output_bytes], code
            return (
                _build_empty_trace(
                    "failed", {"type": "TracerError", "message": "JDI trace unavailable", "line": 1}
                ),
                out_text,
                proc.stderr[: lim.max_output_bytes],
                1,
            )

        # mode="run" (or fallback when JDI helper class is absent).
        try:
            run_proc = subprocess.run(  # noqa: S603
                [java_bin, "-Xmx128m", "-XX:+UseSerialGC", "-cp", str(work), main_class],
                input=stdin_text,
                capture_output=True,
                text=True,
                timeout=lim.max_wall_seconds,
                check=False,
            )
        except subprocess.TimeoutExpired:
            err = {
                "type": "TimeoutError",
                "message": "Java execution exceeded wall-clock limit.",
                "line": 1,
            }
            return _build_empty_trace("timed_out", err), "", "Execution timed out.\n", 124

        status = "succeeded" if run_proc.returncode == 0 else "failed"
        err = (
            None
            if run_proc.returncode == 0
            else {
                "type": "RuntimeExit",
                "message": f"Exited with code {run_proc.returncode}",
                "line": 1,
            }
        )
        return (
            _build_empty_trace(status, err),
            run_proc.stdout[: lim.max_output_bytes],
            (run_proc.stderr or "")[: lim.max_output_bytes],
            0 if run_proc.returncode == 0 else 1,
        )
    finally:
        if cleanup_dir:
            with contextlib.suppress(OSError):
                shutil.rmtree(work, ignore_errors=True)
