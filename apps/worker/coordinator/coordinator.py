"""Separate trusted worker coordinator for KIKIZA LIVE (local dev: Docker runc).

SECURITY BOUNDARY:
- SOLE component allowed to invoke the container runtime (Docker CLI / daemon socket).
- Holds NO database credentials, NO LLM keys, NO user session secrets.
- Polls FastAPI's narrow ``/internal/v1/worker/*`` endpoints with scoped bearer token.
- F-06 SEPARATION (ZERO JSON envelope on container stdout/stderr!):
    * Container FD 1 is 100% RAW untrusted student stdout.
    * Container FD 2 is 100% RAW untrusted student stderr.
    * Authoritative status, stdout/stderr, truncation flags, timeout, OOM, and duration
      are computed solely by the coordinator from OS exit codes, pipe byte counters,
      and wall-clock watchdogs — student stdout is NEVER parsed as JSON or control data.
    * In mode="trace", optional visualization-only trace JSON is read from a dedicated
      per-job ephemeral Docker volume via in-memory ``docker cp`` (rejects symlinks,
      FIFOs, devices, and oversized files) and ALWAYS treated as untrusted data.
- Enforces least-privilege flags on every container:
    --network=none, --ipc=none, --read-only, --cap-drop=ALL,
    --security-opt=no-new-privileges, --user=65532:65532,
    --pids-limit=32, --ulimit nofile=64:64, --ulimit core=0:0,
    --ulimit fsize=16777216:16777216, --memory=128m, --memory-swap=128m, --cpus=1.0,
    --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m, ZERO host mounts, ZERO Docker socket.
- Reaps expired/orphaned managed containers and volumes by label on startup and periodically.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import threading
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from urllib import error as urllib_error
from urllib import request as urllib_request

SANDBOX_IMAGE = os.environ.get("KIKIZA_SANDBOX_IMAGE", "kikiza-sandbox-python:dev")
SANDBOX_IMAGE_MULTILANG = os.environ.get(
    "KIKIZA_SANDBOX_IMAGE_MULTILANG", "kikiza-sandbox-multilang:dev"
)
SANDBOX_IMAGE_C = os.environ.get("KIKIZA_SANDBOX_IMAGE_C", SANDBOX_IMAGE_MULTILANG)
SANDBOX_IMAGE_JAVA = os.environ.get("KIKIZA_SANDBOX_IMAGE_JAVA", SANDBOX_IMAGE_MULTILANG)
API_BASE = os.environ.get("KIKIZA_INTERNAL_API_URL", "http://127.0.0.1:8000").rstrip("/")
WORKER_TOKEN = os.environ.get("KIKIZA_WORKER_TOKEN", "")
WORKER_ID = os.environ.get("KIKIZA_WORKER_ID", f"worker-{secrets.token_hex(4)}")
MAX_OUTPUT_BYTES = 64 * 1024
MAX_TRACE_BYTES = 512 * 1024
MAX_TRACE_TAR_BYTES = MAX_TRACE_BYTES + 64 * 1024
_SAFE_LABEL_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_TRACE_FILE_IN_CONTAINER = "/kikiza-trace/trace.json"


def _docker_bin() -> str:
    return shutil.which("docker") or "docker"


@dataclass(slots=True)
class SandboxResult:
    status: str
    stdout: str = ""
    stderr: str = ""
    stdout_truncated: bool = False
    stderr_truncated: bool = False
    duration_ms: int = 0
    error_summary: dict[str, Any] | None = None
    trace: dict[str, Any] | None = None


def _clip_utf8(raw: bytes, max_bytes: int) -> tuple[str, bool]:
    if len(raw) <= max_bytes:
        return raw.decode("utf-8", errors="replace").replace("\x00", ""), False
    return raw[:max_bytes].decode("utf-8", errors="ignore").replace("\x00", ""), True


def _strip_nul_recursive(value: Any, depth: int = 0) -> Any:
    if depth > 24:
        raise ValueError("trace depth exceeded")
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, list):
        return [_strip_nul_recursive(item, depth + 1) for item in value]
    if isinstance(value, dict):
        return {
            (k.replace("\x00", "") if isinstance(k, str) else str(k)): _strip_nul_recursive(
                v, depth + 1
            )
            for k, v in value.items()
        }
    return value


def docker_is_available() -> bool:
    try:
        proc = subprocess.run(  # noqa: S603
            [_docker_bin(), "version", "--format", "{{.Server.Version}}"],
            capture_output=True,
            timeout=20,
            check=False,
        )
        return proc.returncode == 0
    except Exception:
        return False


def reap_orphaned_containers(max_age_seconds: int = 30) -> int:
    """Remove any leftover managed sandbox containers and trace volumes."""
    removed = 0
    docker = _docker_bin()
    try:
        listed = subprocess.run(  # noqa: S603
            [docker, "ps", "-aq", "--filter", "label=kikiza.managed=true"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if listed.returncode == 0:
            ids = [line.strip() for line in listed.stdout.splitlines() if line.strip()]
            now = time.time()
            for cid in ids:
                insp = subprocess.run(  # noqa: S603
                    [docker, "inspect", "-f", "{{.State.Running}} {{.Created}}", cid],
                    capture_output=True,
                    text=True,
                    timeout=5,
                    check=False,
                )
                if insp.returncode != 0:
                    continue
                parts = insp.stdout.strip().split(" ", 1)
                is_running = parts[0] == "true"
                should_rm = not is_running
                if is_running and len(parts) == 2:
                    try:
                        raw_ts = parts[1].replace("Z", "+00:00")
                        if "." in raw_ts:
                            head, tail = raw_ts.split(".", 1)
                            tz_idx = next((i for i, ch in enumerate(tail) if ch in "+-"), -1)
                            raw_ts = (
                                f"{head}.{tail[:6]}{tail[tz_idx:]}"
                                if tz_idx != -1
                                else f"{head}.{tail[:6]}"
                            )
                        created_ts = datetime.fromisoformat(raw_ts).timestamp()
                        if now - created_ts > max_age_seconds:
                            should_rm = True
                    except ValueError:
                        should_rm = False
                if should_rm:
                    subprocess.run(  # noqa: S603
                        [docker, "rm", "-f", cid],
                        capture_output=True,
                        timeout=5,
                        check=False,
                    )
                    removed += 1

        # Also clean up any orphaned unreferenced ephemeral trace volumes.
        vols = subprocess.run(  # noqa: S603
            [
                docker,
                "volume",
                "ls",
                "-q",
                "--filter",
                "label=kikiza.managed=true",
                "--filter",
                "dangling=true",
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if vols.returncode == 0:
            for vid in [line.strip() for line in vols.stdout.splitlines() if line.strip()]:
                subprocess.run(  # noqa: S603
                    [docker, "volume", "rm", "-f", vid],
                    capture_output=True,
                    timeout=5,
                    check=False,
                )
    except Exception:
        return removed
    return removed


def resolve_sandbox_image(language: str) -> str:
    if language == "c":
        return SANDBOX_IMAGE_C
    if language == "java":
        return SANDBOX_IMAGE_JAVA
    return SANDBOX_IMAGE


def build_sandbox_docker_cmd(
    container_name: str,
    job_id: str,
    limits: dict[str, Any],
    *,
    trace_volume: str | None = None,
    language: str = "python",
) -> list[str]:
    """Build hardened least-privilege Docker command (zero socket/host mounts/network)."""
    is_c = language == "c"
    is_java = language == "java"
    default_mem = 384 if is_java else (192 if is_c else 128)
    max_mem = 512 if is_java else 256
    default_pids = 64 if is_java else (48 if is_c else 32)
    mem_mib = min(max(int(limits.get("memory_limit_mib", default_mem)), 32), max_mem)
    cpus = min(max(float(limits.get("cpus", 1.0)), 0.1), 2.0)
    pids = min(max(int(limits.get("pids_limit", default_pids)), 8), 96 if is_java else 64)
    safe_job_id = job_id if _SAFE_LABEL_ID_RE.fullmatch(job_id) else "invalid"

    cmd = [
        _docker_bin(),
        "create",
        "-i",
        "--name",
        container_name,
        "--label",
        "kikiza.managed=true",
        "--label",
        f"kikiza.job_id={safe_job_id}",
        "--network=none",
        "--ipc=none",
        "--read-only",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,nodev,size=16m",  # noqa: S108
        "--user",
        "65532:65532",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit",
        str(pids),
        "--ulimit",
        f"nofile={'128:128' if is_java else '64:64'}",
        "--ulimit",
        "core=0:0",
        "--ulimit",
        "fsize=16777216:16777216",
        "--memory",
        f"{mem_mib}m",
        "--memory-swap",
        f"{mem_mib}m",
        "--cpus",
        f"{cpus:.2f}",
        "--env",
        "PYTHONDONTWRITEBYTECODE=1",
        "--env",
        "PYTHONNOUSERSITE=1",
        "--env",
        "HOME=/tmp",
    ]
    if is_c:
        # C compilation requires an isolated executable tmpfs (never a host bind mount).
        cmd.extend(
            [
                "--tmpfs",
                "/work:rw,exec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700",
            ]
        )
    elif is_java:
        cmd.extend(
            [
                "--tmpfs",
                "/work:rw,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700",
            ]
        )
    if trace_volume is not None:
        # Ephemeral Docker-managed volume (NOT a host bind mount) for visualization trace only.
        cmd.extend(["--mount", f"type=volume,src={trace_volume},dst=/kikiza-trace"])
    cmd.append(resolve_sandbox_image(language))
    return cmd


def _read_bounded(
    stream: Any, limit: int, out_chunks: list[bytes], overflow_flag: list[bool]
) -> None:
    total = 0
    with contextlib.suppress(OSError, ValueError):
        while True:
            chunk = stream.read(8192)
            if not chunk:
                break
            if total + len(chunk) > limit:
                rem = max(0, limit - total)
                if rem > 0:
                    out_chunks.append(chunk[:rem])
                    total += rem
                overflow_flag[0] = True
                break
            out_chunks.append(chunk)
            total += len(chunk)


def _create_trace_volume(name: str, job_id: str) -> bool:
    safe_job_id = job_id if _SAFE_LABEL_ID_RE.fullmatch(job_id) else "invalid"
    proc = subprocess.run(  # noqa: S603
        [
            _docker_bin(),
            "volume",
            "create",
            "--label",
            "kikiza.managed=true",
            "--label",
            f"kikiza.job_id={safe_job_id}",
            name,
        ],
        capture_output=True,
        timeout=10,
        check=False,
    )
    return proc.returncode == 0


def _read_trace_from_container(
    container_name: str, authoritative_status: str
) -> dict[str, Any] | None:
    """Safely read trace.json from a stopped container via in-memory docker cp tar stream.

    Rejects symlinks, hardlinks, FIFOs, devices, and oversized files. Never extracts to host disk.
    Always overrides trace["status"] with the coordinator's authoritative OS/watchdog status.
    """
    proc: subprocess.Popen[bytes] | None = None
    try:
        proc = subprocess.Popen(  # noqa: S603
            [_docker_bin(), "cp", f"{container_name}:{_TRACE_FILE_IN_CONTAINER}", "-"],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        chunks: list[bytes] = []
        overflow = [False]
        t = threading.Thread(
            target=_read_bounded,
            args=(proc.stdout, MAX_TRACE_TAR_BYTES, chunks, overflow),
            daemon=True,
        )
        t.start()
        try:
            exit_code = proc.wait(timeout=5.0)
        except subprocess.TimeoutExpired:
            proc.kill()
            return None
        t.join(timeout=1.0)
        if exit_code != 0 or overflow[0]:
            return None

        raw_tar = b"".join(chunks)
        with tarfile.open(fileobj=io.BytesIO(raw_tar), mode="r|") as tf:
            member = tf.next()
            if member is None or not member.isreg():
                return None
            if member.size <= 0 or member.size > MAX_TRACE_BYTES + 4096:
                return None
            extracted = tf.extractfile(member)
            if extracted is None:
                return None
            raw_json = extracted.read(MAX_TRACE_BYTES + 4097)
            if len(raw_json) > MAX_TRACE_BYTES + 4096:
                return None

        parsed = json.loads(raw_json.decode("utf-8", errors="replace"))
        if not isinstance(parsed, dict):
            return None
        cleaned = _strip_nul_recursive(parsed)
        if not isinstance(cleaned, dict):
            return None
        # Re-encode to guarantee valid finite JSON within byte bound.
        encoded = json.dumps(cleaned, allow_nan=False, separators=(",", ":")).encode("utf-8")
        if len(encoded) > MAX_TRACE_BYTES + 4096:
            return None
        # Authoritative status NEVER comes from the sandbox file!
        cleaned["status"] = authoritative_status
        return cleaned
    except Exception:
        return None
    finally:
        if proc is not None and proc.poll() is None:
            with contextlib.suppress(OSError):
                proc.kill()


def _extract_error_from_trace(trace: dict[str, Any] | None, exit_code: int) -> dict[str, Any]:
    if isinstance(trace, dict) and isinstance(trace.get("error"), dict):
        raw_err = trace["error"]
        err_type = raw_err.get("type")
        err_msg = raw_err.get("message")
        err_line = raw_err.get("line")
        if type(err_type) is str and type(err_msg) is str and type(err_line) is int:
            return {
                "type": err_type[:64],
                "message": err_msg[:240],
                "line": max(1, err_line),
            }
    return {
        "type": "RuntimeExit",
        "message": f"Process exited with code {exit_code}",
        "line": 1,
    }


def execute_in_sandbox(job: dict[str, Any]) -> SandboxResult:
    """Execute one untrusted Python job inside an ephemeral isolated container.

    Student stdout/stderr are NEVER parsed as JSON or control messages.
    """
    job_id = str(job["job_id"])
    language = str(job.get("language", "python"))
    if language not in ("python", "c", "java"):
        return SandboxResult(
            status="sandbox_error",
            error_summary={
                "type": "UnsupportedLanguage",
                "message": f"Language '{language}' is not supported",
                "line": 1,
            },
        )
    mode = str(job.get("mode", "trace"))
    is_trace = mode == "trace"
    limits = job.get("limits") if isinstance(job.get("limits"), dict) else {}
    max_hard = 10.0 if language == "java" else (8.0 if language == "c" else 6.0)
    default_hard = 8.0 if language == "java" else (6.0 if language == "c" else 3.0)
    hard_timeout = min(max(float(limits.get("hard_timeout_seconds", default_hard)), 0.5), max_hard)
    run_id = secrets.token_hex(8)
    container_name = f"kikiza-sbx-{run_id}"
    trace_volume = f"kikiza-trc-{run_id}" if is_trace else None

    if trace_volume is not None and not _create_trace_volume(trace_volume, job_id):
        return SandboxResult(
            status="sandbox_error",
            error_summary={
                "type": "VolumeCreateError",
                "message": "Unable to allocate ephemeral trace volume",
                "line": 1,
            },
        )

    create_cmd = build_sandbox_docker_cmd(
        container_name, job_id, limits, trace_volume=trace_volume, language=language
    )
    payload_bytes = json.dumps(
        {
            "language": language,
            "mode": "trace" if is_trace else "run",
            "source_code": job.get("source_code", ""),
            "stdin_text": job.get("stdin_text", ""),
            "limits": {
                "max_steps": limits.get("max_steps", 500),
                "max_trace_bytes": limits.get("max_trace_bytes", MAX_TRACE_BYTES),
                "max_wall_seconds": limits.get("max_wall_seconds", 2.5),
            },
        }
    ).encode("utf-8")

    timed_out = False
    stdout_chunks: list[bytes] = []
    stderr_chunks: list[bytes] = []
    stdout_overflow = [False]
    stderr_overflow = [False]
    exit_code: int | None = None
    trace: dict[str, Any] | None = None
    start = time.monotonic()

    try:
        created = subprocess.run(  # noqa: S603
            create_cmd,
            capture_output=True,
            timeout=10,
            check=False,
        )
        if created.returncode != 0:
            return SandboxResult(
                status="sandbox_error",
                error_summary={
                    "type": "ContainerCreateError",
                    "message": "Failed to create sandbox container",
                    "line": 1,
                },
            )

        # Measure execution wall-clock strictly from container start (excludes docker create).
        start = time.monotonic()
        proc = subprocess.Popen(  # noqa: S603
            [_docker_bin(), "start", "-a", "-i", container_name],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        t_out = threading.Thread(
            target=_read_bounded,
            args=(proc.stdout, MAX_OUTPUT_BYTES, stdout_chunks, stdout_overflow),
            daemon=True,
        )
        t_err = threading.Thread(
            target=_read_bounded,
            args=(proc.stderr, MAX_OUTPUT_BYTES, stderr_chunks, stderr_overflow),
            daemon=True,
        )
        t_out.start()
        t_err.start()

        if proc.stdin is not None:
            # Daemon thread prevents payloads > pipe buffer from deadlocking the watchdog.
            def _write_stdin(pipe: Any, data: bytes) -> None:
                with contextlib.suppress(BrokenPipeError, OSError, ValueError):
                    pipe.write(data)
                    pipe.close()

            threading.Thread(
                target=_write_stdin, args=(proc.stdin, payload_bytes), daemon=True
            ).start()

        deadline = start + hard_timeout
        while proc.poll() is None:
            if time.monotonic() >= deadline:
                timed_out = True
                _force_kill_container(container_name)
                proc.kill()
                break
            if stdout_overflow[0] or stderr_overflow[0]:
                _force_kill_container(container_name)
                proc.kill()
                break
            time.sleep(0.05)

        t_out.join(timeout=1.0)
        t_err.join(timeout=1.0)
        exit_code = proc.wait(timeout=2.0)

        # Read optional visualization trace ONLY on clean non-killed container termination.
        if (
            is_trace
            and not timed_out
            and not stdout_overflow[0]
            and not stderr_overflow[0]
            and exit_code != 137
        ):
            tentative_status = "succeeded" if exit_code == 0 else "failed"
            trace = _read_trace_from_container(container_name, tentative_status)
    except FileNotFoundError:
        return SandboxResult(
            status="sandbox_error",
            error_summary={
                "type": "DockerUnavailable",
                "message": "Container runtime unavailable",
                "line": 1,
            },
        )
    except Exception as exc:
        _force_kill_container(container_name)
        return SandboxResult(
            status="sandbox_error",
            error_summary={
                "type": type(exc).__name__,
                "message": "Sandbox invocation failed",
                "line": 1,
            },
        )
    finally:
        # Unconditional cleanup of container AND ephemeral trace volume on every exit path.
        _force_remove_container(container_name)
        if trace_volume is not None:
            _force_remove_volume(trace_volume)

    duration_ms = int((time.monotonic() - start) * 1000)
    # Raw stdout/stderr are ALWAYS treated verbatim as untrusted student output.
    out_str, out_trunc = _clip_utf8(b"".join(stdout_chunks), MAX_OUTPUT_BYTES)
    err_str, err_trunc = _clip_utf8(b"".join(stderr_chunks), MAX_OUTPUT_BYTES)

    if timed_out:
        return SandboxResult(
            status="timed_out",
            stdout=out_str,
            stderr=err_str,
            stdout_truncated=out_trunc or stdout_overflow[0],
            stderr_truncated=err_trunc or stderr_overflow[0],
            duration_ms=duration_ms,
            error_summary={
                "type": "TimeoutError",
                "message": f"Execution exceeded {hard_timeout:.1f}s wall-clock limit",
                "line": 1,
            },
            trace=None,
        )

    if stdout_overflow[0] or stderr_overflow[0]:
        return SandboxResult(
            status="output_truncated",
            stdout=out_str,
            stderr=err_str,
            stdout_truncated=stdout_overflow[0] or out_trunc,
            stderr_truncated=stderr_overflow[0] or err_trunc,
            duration_ms=duration_ms,
            error_summary={
                "type": "OutputLimitError",
                "message": "Output exceeded maximum allowed size",
                "line": 1,
            },
            trace=None,
        )

    if exit_code == 137:
        return SandboxResult(
            status="memory_limit_exceeded",
            stdout=out_str,
            stderr=err_str,
            stdout_truncated=out_trunc,
            stderr_truncated=err_trunc,
            duration_ms=duration_ms,
            error_summary={
                "type": "MemoryLimitExceeded",
                "message": "Container terminated (OOM / memory limit exceeded)",
                "line": 1,
            },
            trace=None,
        )

    if exit_code == 0:
        return SandboxResult(
            status="succeeded",
            stdout=out_str,
            stderr=err_str,
            stdout_truncated=out_trunc,
            stderr_truncated=err_trunc,
            duration_ms=duration_ms,
            error_summary=None,
            trace=trace,
        )

    return SandboxResult(
        status="failed",
        stdout=out_str,
        stderr=err_str,
        stdout_truncated=out_trunc,
        stderr_truncated=err_trunc,
        duration_ms=duration_ms,
        error_summary=_extract_error_from_trace(trace, exit_code if exit_code is not None else -1),
        trace=trace,
    )


def _force_kill_container(name: str) -> None:
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        subprocess.run(  # noqa: S603
            [_docker_bin(), "kill", name],
            capture_output=True,
            timeout=3,
            check=False,
        )


def _force_remove_container(name: str) -> None:
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        subprocess.run(  # noqa: S603
            [_docker_bin(), "rm", "-f", name],
            capture_output=True,
            timeout=3,
            check=False,
        )


def _force_remove_volume(name: str) -> None:
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        subprocess.run(  # noqa: S603
            [_docker_bin(), "volume", "rm", "-f", name],
            capture_output=True,
            timeout=5,
            check=False,
        )


def _internal_post(path: str, body: dict[str, Any]) -> dict[str, Any]:
    if not API_BASE.startswith(("http://", "https://")):
        raise ValueError("KIKIZA_INTERNAL_API_URL must use http:// or https://")
    req = urllib_request.Request(  # noqa: S310
        f"{API_BASE}{path}",
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {WORKER_TOKEN}",
        },
    )
    with urllib_request.urlopen(req, timeout=10) as resp:  # noqa: S310
        data = resp.read().decode("utf-8")
        return json.loads(data) if data else {}


def run_coordinator_loop() -> None:
    if len(WORKER_TOKEN) < 32:
        raise SystemExit("KIKIZA_WORKER_TOKEN (>= 32 chars) is required.")

    stop_event = threading.Event()

    def _handle_stop(_sig: int, _frame: Any) -> None:
        stop_event.set()

    signal.signal(signal.SIGINT, _handle_stop)
    signal.signal(signal.SIGTERM, _handle_stop)

    print(f"KIKIZA worker-exec coordinator started (id={WORKER_ID}, image={SANDBOX_IMAGE})")
    reap_orphaned_containers()

    last_reap = time.monotonic()
    while not stop_event.is_set():
        if time.monotonic() - last_reap > 30:
            reap_orphaned_containers()
            last_reap = time.monotonic()

        if not docker_is_available():
            print(
                "WARNING: Docker daemon unavailable; pausing claims (fail closed).",
                file=sys.stderr,
            )
            stop_event.wait(2.0)
            continue

        try:
            claimed = _internal_post(
                "/internal/v1/worker/claim",
                {"worker_id": WORKER_ID, "runtime_kind": "docker-runc-dev"},
            )
        except urllib_error.URLError as exc:
            print(f"WARNING: Internal API unreachable: {exc.reason}", file=sys.stderr)
            stop_event.wait(1.5)
            continue
        except Exception as exc:
            print(f"WARNING: Claim error: {type(exc).__name__}", file=sys.stderr)
            stop_event.wait(1.5)
            continue

        job = claimed.get("job")
        if not job:
            stop_event.wait(0.25)
            continue

        res = execute_in_sandbox(job)
        try:
            _internal_post(
                f"/internal/v1/worker/jobs/{job['job_id']}/result",
                {
                    "lease_token": job["lease_token"],
                    "status": res.status,
                    "stdout": res.stdout,
                    "stderr": res.stderr,
                    "stdout_truncated": res.stdout_truncated,
                    "stderr_truncated": res.stderr_truncated,
                    "duration_ms": res.duration_ms,
                    "error_summary": res.error_summary,
                    "trace": res.trace,
                },
            )
        except Exception as exc:
            print(
                f"ERROR reporting result for job {job['job_id']}: {type(exc).__name__}",
                file=sys.stderr,
            )


if __name__ == "__main__":
    run_coordinator_loop()
