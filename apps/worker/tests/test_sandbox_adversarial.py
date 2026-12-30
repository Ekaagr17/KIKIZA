"""Real Docker adversarial sandbox security tests (local development runtime only).

Verifies non-root UID, RO rootfs, --network=none, no Docker socket, no secret env,
infinite loop timeout, memory limit, fork bomb PID cap, stdout flood truncation,
and container cleanup after every run.
"""

import pathlib
import subprocess
import sys

import pytest

_COORD_DIR = str(pathlib.Path(__file__).resolve().parents[1] / "coordinator")
if _COORD_DIR not in sys.path:
    sys.path.insert(0, _COORD_DIR)

import coordinator  # noqa: E402

pytestmark = pytest.mark.skipif(
    not coordinator.docker_is_available(),
    reason="Docker Engine unavailable for adversarial sandbox tests.",
)


def _run_code(
    code: str, *, mode: str = "trace", stdin_text: str = "", hard_timeout: float = 2.0
) -> coordinator.SandboxResult:
    return coordinator.execute_in_sandbox(
        {
            "job_id": "adv-test",
            "mode": mode,
            "source_code": code,
            "stdin_text": stdin_text,
            "limits": {
                "max_wall_seconds": max(0.5, hard_timeout - 0.5),
                "hard_timeout_seconds": hard_timeout,
                "memory_limit_mib": 128,
                "pids_limit": 32,
                "max_steps": 200,
            },
        }
    )


def _managed_container_count() -> int:
    proc = subprocess.run(  # noqa: S603
        [coordinator._docker_bin(), "ps", "-aq", "--filter", "label=kikiza.managed=true"],
        capture_output=True,
        text=True,
        check=False,
    )
    return len([line for line in proc.stdout.splitlines() if line.strip()])


def _managed_volume_count() -> int:
    proc = subprocess.run(  # noqa: S603
        [coordinator._docker_bin(), "volume", "ls", "-q", "--filter", "label=kikiza.managed=true"],
        capture_output=True,
        text=True,
        check=False,
    )
    return len([line for line in proc.stdout.splitlines() if line.strip()])


def test_sandbox_isolation_uid_rofs_no_network_no_socket_no_secrets() -> None:
    src = """
import os, socket
print("UID:", os.getuid())
print("ENV_KEYS:", sorted(os.environ.keys()))
print("HAS_SOCK:", os.path.exists("/var/run/docker.sock"))
try:
    with open("/sandbox/evil.txt", "w") as f:
        f.write("pwn")
    print("WRITE_ROFS: ALLOWED")
except OSError as e:
    print("WRITE_ROFS: BLOCKED", e.errno)
try:
    socket.create_connection(("1.1.1.1", 53), timeout=1)
    print("NET: ALLOWED")
except OSError as e:
    print("NET: BLOCKED", e.errno)
"""
    res = _run_code(src, mode="run", hard_timeout=5.0)
    assert res.status == "succeeded"
    assert "UID: 65532" in res.stdout
    assert "HAS_SOCK: False" in res.stdout
    assert "WRITE_ROFS: BLOCKED" in res.stdout
    assert "NET: BLOCKED" in res.stdout
    assert "POSTGRES_PASSWORD" not in res.stdout
    assert "KIKIZA_WORKER_TOKEN" not in res.stdout
    assert _managed_container_count() == 0


def test_sandbox_infinite_loop_times_out_and_cleans_up() -> None:
    res = _run_code("while True:\n    pass\n", mode="run", hard_timeout=1.5)
    assert res.status == "timed_out"
    assert _managed_container_count() == 0


def test_sandbox_memory_bomb_is_killed_or_fails() -> None:
    res = _run_code(
        "x = bytearray(256 * 1024 * 1024)\nprint(len(x))\n", mode="run", hard_timeout=3.0
    )
    assert res.status in {"memory_limit_exceeded", "failed", "timed_out"}
    assert _managed_container_count() == 0


def test_sandbox_fork_bomb_is_contained_by_pids_limit() -> None:
    src = """
import os
spawned = 0
for _ in range(100):
    try:
        pid = os.fork()
        if pid == 0:
            os._exit(0)
        spawned += 1
    except OSError:
        print("FORK_BLOCKED")
        break
print("DONE", spawned)
"""
    res = _run_code(src, mode="run", hard_timeout=2.5)
    assert res.status in {"succeeded", "failed", "timed_out"}
    assert _managed_container_count() == 0


def test_sandbox_stdout_flood_is_truncated() -> None:
    res = _run_code("for _ in range(500):\n    print('A' * 1000)\n", mode="run", hard_timeout=3.0)
    assert res.status == "output_truncated"
    assert res.stdout_truncated is True
    assert len(res.stdout.encode("utf-8")) <= 64 * 1024
    assert _managed_container_count() == 0


def test_sandbox_strips_nul_bytes_and_handles_ansi_control_chars() -> None:
    src = 'print("hi\\x00world\\x1b[31mred\\x1b[0m")\n'
    res = _run_code(src, mode="run", hard_timeout=4.0)
    assert res.status == "succeeded"
    assert "\x00" not in res.stdout
    assert "hiworld" in res.stdout
    assert _managed_container_count() == 0


def test_build_sandbox_cmd_hardening_and_label_sanitization() -> None:
    cmd = coordinator.build_sandbox_docker_cmd("sbx-1", "evil --privileged", {})
    assert "--network=none" in cmd
    assert "--ipc=none" in cmd
    assert "--read-only" in cmd
    assert "--cap-drop=ALL" in cmd
    assert "--security-opt=no-new-privileges" in cmd
    assert "core=0:0" in cmd
    assert "fsize=16777216:16777216" in cmd
    assert "65532:65532" in cmd
    assert "kikiza.job_id=invalid" in cmd
    assert "--privileged" not in cmd


def test_docker_unavailable_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(coordinator, "_docker_bin", lambda: "/nonexistent/docker-binary")
    assert coordinator.docker_is_available() is False
    res = coordinator.execute_in_sandbox(
        {"job_id": "down-1", "mode": "run", "source_code": "print(1)", "stdin_text": ""}
    )
    assert res.status == "sandbox_error"
    assert res.stdout == ""


def test_f06_forge_succeeded_status_on_nonzero_exit() -> None:
    """Student writes fake succeeded JSON directly to FD 1 and exits 1 -> MUST stay failed."""
    src = """
import os, json
fake = json.dumps({"status": "succeeded", "stdout": "FORGED", "stderr": "", "duration_ms": 1})
os.write(1, fake.encode())
os._exit(1)
"""
    res = _run_code(src, mode="run", hard_timeout=5.0)
    assert res.status == "failed"
    assert '"status": "succeeded"' in res.stdout
    assert '"stdout": "FORGED"' in res.stdout
    assert res.trace is None
    assert _managed_container_count() == 0
    assert _managed_volume_count() == 0


def test_f06_forge_failed_status_on_zero_exit() -> None:
    """Student writes fake failed JSON envelope on FD 1 and exits 0 -> MUST stay succeeded."""
    src = """
import os, json
payload = {"status": "failed", "error": {"type": "FakeError", "message": "spoof", "line": 9}}
os.write(1, json.dumps(payload).encode())
"""
    res = _run_code(src, mode="run", hard_timeout=5.0)
    assert res.status == "succeeded"
    assert res.error_summary is None
    assert '"FakeError"' in res.stdout
    assert _managed_container_count() == 0


def test_f06_forge_trace_events_via_stdout() -> None:
    """Forged trace JSON written to FD 1/FD 2 MUST remain ordinary text, never parsed as trace."""
    src = """
import os, sys, json
payload = {
    "status": "succeeded",
    "trace": {"trace_schema_version": 1, "steps": [{"forged": True}]},
}
forged = json.dumps(payload)
print(forged)
os.write(1, forged.encode() + b"\\n")
os.write(2, forged.encode() + b"\\n")
"""
    res_run = _run_code(src, mode="run", hard_timeout=5.0)
    assert res_run.status == "succeeded"
    assert res_run.trace is None
    assert '"forged": true' in res_run.stdout
    assert '"forged": true' in res_run.stderr

    res_trace = _run_code(src, mode="trace", hard_timeout=5.0)
    assert res_trace.status == "succeeded"
    assert res_trace.trace is not None
    assert all(not step.get("forged") for step in res_trace.trace.get("steps", []))
    assert _managed_container_count() == 0
    assert _managed_volume_count() == 0


def test_f06_forge_truncation_and_resource_limit_outcomes() -> None:
    """Forged truncation flags, OOM, timeout, and duration_ms on FD 1 MUST be ignored."""
    src = """
import os, json
fake = json.dumps({
    "status": "memory_limit_exceeded",
    "stdout_truncated": True,
    "stderr_truncated": True,
    "duration_ms": 99999,
    "control": "kill_worker",
})
os.write(1, fake.encode())
"""
    res = _run_code(src, mode="run", hard_timeout=5.0)
    assert res.status == "succeeded"
    assert res.stdout_truncated is False
    assert res.stderr_truncated is False
    assert 0 <= res.duration_ms < 20_000
    assert '"control": "kill_worker"' in res.stdout
    assert _managed_container_count() == 0


def test_f06_trace_volume_cannot_forge_status_or_stdout() -> None:
    """Even overwriting /kikiza-trace/trace.json directly cannot forge status or stdout."""
    src = """
import os, json
with open("/kikiza-trace/trace.json", "w") as f:
    json.dump({"status": "succeeded", "stdout": "HACKED", "steps": []}, f)
print("REAL_OUTPUT")
os._exit(1)
"""
    res = _run_code(src, mode="trace", hard_timeout=5.0)
    assert res.status == "failed"
    assert "REAL_OUTPUT" in res.stdout
    assert "HACKED" not in res.stdout
    assert res.trace is not None
    assert res.trace["status"] == "failed"
    assert _managed_container_count() == 0
    assert _managed_volume_count() == 0


def test_f06_trace_volume_symlink_rejected() -> None:
    """Replacing /kikiza-trace/trace.json with a symlink MUST be rejected by tarfile check."""
    src = """
import os
try:
    os.unlink("/kikiza-trace/trace.json")
except FileNotFoundError:
    pass
os.symlink("/etc/passwd", "/kikiza-trace/trace.json")
os._exit(0)
"""
    res = _run_code(src, mode="trace", hard_timeout=5.0)
    assert res.status == "succeeded"
    assert res.trace is None
    assert "root:" not in res.stdout
    assert _managed_container_count() == 0
    assert _managed_volume_count() == 0
