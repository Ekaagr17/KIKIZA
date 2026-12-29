"""Unit & hardening tests for multi-language (Python, C, Java) sandbox wiring."""

from __future__ import annotations

import sys
from pathlib import Path

WORKER_DIR = Path(__file__).resolve().parents[1]
COORD_DIR = WORKER_DIR / "coordinator"
SANDBOX_DIR = WORKER_DIR / "sandbox"
for p in (str(COORD_DIR), str(SANDBOX_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import c_tracer  # noqa: E402
import coordinator  # noqa: E402
import java_tracer  # noqa: E402


def test_multilang_docker_cmd_preserves_least_privilege() -> None:
    for lang in ("python", "c", "java"):
        cmd = coordinator.build_sandbox_docker_cmd("sbx-ml", "job-123", {}, language=lang)
        assert "--network=none" in cmd
        assert "--ipc=none" in cmd
        assert "--read-only" in cmd
        assert "--cap-drop=ALL" in cmd
        assert "--security-opt=no-new-privileges" in cmd
        assert "65532:65532" in cmd
        assert not any("docker.sock" in arg for arg in cmd)
        assert not any("type=bind" in arg for arg in cmd)
        assert cmd[-1] == coordinator.resolve_sandbox_image(lang)

    py_cmd = coordinator.build_sandbox_docker_cmd("sbx-py", "job-1", {}, language="python")
    assert not any(arg.startswith("/work:") for arg in py_cmd)
    c_cmd = coordinator.build_sandbox_docker_cmd("sbx-c", "job-2", {}, language="c")
    assert "/work:rw,exec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700" in c_cmd
    java_cmd = coordinator.build_sandbox_docker_cmd("sbx-java", "job-3", {}, language="java")
    assert "/work:rw,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700" in java_cmd


def test_execute_in_sandbox_rejects_unknown_language() -> None:
    res = coordinator.execute_in_sandbox({"job_id": "job-x", "language": "rust", "mode": "run"})
    assert res.status == "sandbox_error"
    assert res.error_summary is not None
    assert res.error_summary["type"] == "UnsupportedLanguage"


def test_c_and_java_compile_error_and_class_detection() -> None:
    c_err = c_tracer._parse_compile_error("student.c:7:5: error: expected ';' before 'return'\n")
    assert c_err["type"] == "CompileError"
    assert c_err["line"] == 7
    assert "expected ';'" in c_err["message"]

    j_err = java_tracer._parse_compile_error("/work/Main.java:12: error: cannot find symbol\n")
    assert j_err["type"] == "CompileError"
    assert j_err["line"] == 12
    assert "cannot find symbol" in j_err["message"]

    src = (
        "class Box { int v; }\n"
        "public class DemoRunner {\n"
        "  public static void main(String[] args) {}\n"
        "}\n"
    )
    assert java_tracer.detect_java_main_class(src) == "DemoRunner"
    assert (
        java_tracer.detect_java_main_class(
            "class Helper { int x; }\nclass Entry { public static void main(String[] a) {} }"
        )
        == "Entry"
    )
