"""Bounded C11 compiler & GDB-based stack/heap/pointer execution tracer.

SECURITY NOTE:
- Must ONLY run inside an isolated disposable sandbox container (never on a host process).
- Emits ``trace_schema_version: 1`` JSON compatible with ``apps/web/src/lib/trace-replay.ts``.
- Tracks stack variable addresses, pointer targets (``points_to``), and ``malloc``/``free``
  lifetimes (``freed: true`` for dangling pointers).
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
import time
from dataclasses import dataclass
from typing import Any

TRACE_SCHEMA_VERSION = 1
_GCC_ERR_RE = re.compile(r"student\.c:(\d+)(?::\d+)?:\s*(?:fatal )?error:\s*(.+)")


@dataclass(slots=True)
class CTraceLimits:
    max_steps: int = 500
    max_trace_bytes: int = 512 * 1024
    max_wall_seconds: float = 3.0
    compile_timeout_seconds: float = 4.0
    max_output_bytes: int = 64 * 1024


def _work_dir() -> tuple[pathlib.Path, bool]:
    base = pathlib.Path("/work")
    if base.is_dir() and os.access(base, os.W_OK):
        return base, False
    return pathlib.Path(tempfile.mkdtemp(prefix="kikiza-c-")), True


def _parse_compile_error(stderr: str) -> dict[str, Any]:
    match = _GCC_ERR_RE.search(stderr)
    if match:
        return {
            "type": "CompileError",
            "message": match.group(2).strip()[:240],
            "line": max(1, int(match.group(1))),
        }
    first_line = (stderr.strip().splitlines() or ["C compilation failed"])[0]
    return {"type": "CompileError", "message": first_line[:240], "line": 1}


def _safe_hex_addr(raw: int) -> str:
    # Keep deterministic low 6 hex digits so MemoryCanvas regex ^0x[0-9a-fA-F]{1,16}$ matches.
    return f"0x{raw:x}"


_GDB_TRACE_SCRIPT = r"""
import gdb
import json
import os
import re
import time

CFG_PATH = os.environ["KIKIZA_GDB_CFG"]
with open(CFG_PATH, "r", encoding="utf-8") as fh:
    CFG = json.load(fh)

SRC_NAME = CFG["src_path"]
OUT_JSON = CFG["trace_out"]
STDOUT_FILE = CFG["stdout_file"]
MAX_STEPS = int(CFG.get("max_steps", 200))
MAX_BYTES = int(CFG.get("max_trace_bytes", 512 * 1024))
MAX_WALL = float(CFG.get("max_wall_seconds", 3.0))
MAX_FRAMES = 24
MAX_LOCALS = 24
MAX_ITEMS = 16

allocs = {}  # addr_int -> {"size": int, "freed": bool, "id": "obj_N"}
next_obj_id = 1
steps = []
actual_bytes = 0
last_stdout_len = 0
start_time = time.monotonic()
truncated_reason = None

def read_stdout_delta():
    global last_stdout_len
    try:
        with open(STDOUT_FILE, "rb") as fh:
            data = fh.read(65536)
        text = data.decode("utf-8", errors="replace").replace("\x00", "")
        if len(text) <= last_stdout_len:
            return ""
        delta = text[last_stdout_len:]
        last_stdout_len = len(text)
        return delta[:1024]
    except Exception:
        return ""

def alloc_entry(addr, size):
    global next_obj_id
    if addr <= 0:
        return
    if addr not in allocs:
        allocs[addr] = {
            "id": f"obj_{next_obj_id}",
            "size": max(0, int(size)),
            "freed": False,
        }
        next_obj_id += 1
    else:
        allocs[addr]["size"] = max(0, int(size))
        allocs[addr]["freed"] = False

class MallocFinishBP(gdb.FinishBreakpoint):
    def __init__(self, size):
        super().__init__(internal=True)
        self._size = size
    def stop(self):
        try:
            rv = int(gdb.parse_and_eval("$rax"))
            alloc_entry(rv, self._size)
        except Exception:
            pass
        return False

class MallocBP(gdb.Breakpoint):
    def stop(self):
        try:
            sz = int(gdb.parse_and_eval("$rdi"))
            MallocFinishBP(sz)
        except Exception:
            pass
        return False

class CallocBP(gdb.Breakpoint):
    def stop(self):
        try:
            cnt = int(gdb.parse_and_eval("$rdi"))
            esz = int(gdb.parse_and_eval("$rsi"))
            MallocFinishBP(max(0, cnt) * max(0, esz))
        except Exception:
            pass
        return False

class FreeBP(gdb.Breakpoint):
    def stop(self):
        try:
            ptr = int(gdb.parse_and_eval("$rdi"))
            if ptr in allocs:
                allocs[ptr]["freed"] = True
        except Exception:
            pass
        return False

def fmt_addr(val):
    return f"0x{int(val):x}"

def in_student_src(sal):
    if sal is None or sal.symtab is None:
        return False
    fname = sal.symtab.fullname() or sal.symtab.filename or ""
    return os.path.basename(fname) == os.path.basename(SRC_NAME)

def encode_value(val, known_addrs, heap):
    try:
        t = val.type.strip_typedefs()
        raw_type_str = str(val.type)[:48]
        addr_meta = {}
        try:
            a = int(val.address)
            if a > 0:
                addr_meta["address"] = fmt_addr(a)
        except Exception:
            pass

        if t.code == gdb.TYPE_CODE_PTR:
            ptr = int(val)
            res = {
                "kind": "str",
                "value": fmt_addr(ptr) if ptr else "NULL",
                "declared_type": raw_type_str,
            }
            res.update(addr_meta)
            if ptr in allocs:
                info = allocs[ptr]
                res = {
                    "kind": "ref",
                    "id": info["id"],
                    "declared_type": raw_type_str,
                    "points_to": info["id"],
                }
                res.update(addr_meta)
                if info["freed"]:
                    res["freed"] = True
                if info["id"] not in heap:
                    items = []
                    is_int_ptr = "int" in raw_type_str
                    est_len = info["size"] // 4 if is_int_ptr else info["size"]
                    count = min(MAX_ITEMS, max(0, est_len) if is_int_ptr else min(est_len, 8))
                    if count > 0 and not info["freed"]:
                        inferior = gdb.selected_inferior()
                        for i in range(count):
                            try:
                                if is_int_ptr:
                                    b = inferior.read_memory(ptr + i * 4, 4).tobytes()
                                    val_int = int.from_bytes(b, "little", signed=True)
                                    items.append({"kind": "int", "value": val_int})
                                else:
                                    b = inferior.read_memory(ptr + i, 1).tobytes()
                                    items.append({"kind": "int", "value": b[0]})
                            except Exception:
                                break
                    heap[info["id"]] = {
                        "kind": "array",
                        "declared_type": raw_type_str,
                        "address": fmt_addr(ptr),
                        "length": count,
                        "items": items,
                        "truncated": est_len > count,
                        **({"freed": True} if info["freed"] else {}),
                    }
            elif ptr in known_addrs:
                res["points_to"] = fmt_addr(ptr)
            return res

        if t.code == gdb.TYPE_CODE_BOOL:
            res = {"kind": "bool", "value": bool(int(val)), "declared_type": raw_type_str}
            res.update(addr_meta)
            return res
        if t.code == gdb.TYPE_CODE_INT:
            res = {"kind": "int", "value": int(val), "declared_type": raw_type_str}
            res.update(addr_meta)
            return res
        if t.code == gdb.TYPE_CODE_FLT:
            fv = float(val)
            safe_fv = fv if (fv == fv and abs(fv) != float("inf")) else str(fv)
            res = {"kind": "float", "value": safe_fv, "declared_type": raw_type_str}
            res.update(addr_meta)
            return res
        res = {"kind": "opaque", "type_name": raw_type_str, "declared_type": raw_type_str}
        res.update(addr_meta)
        return res
    except Exception:
        return {"kind": "opaque", "type_name": "uninit"}

def snapshot(event_name):
    global actual_bytes, truncated_reason
    if len(steps) >= MAX_STEPS:
        truncated_reason = "trace_truncated"
        return False
    if time.monotonic() - start_time > MAX_WALL:
        truncated_reason = "timed_out"
        return False

    frame = gdb.newest_frame()
    raw_frames = []
    known_addrs = set()
    cur = frame
    while cur is not None and len(raw_frames) < MAX_FRAMES:
        sal = cur.find_sal()
        if in_student_src(sal):
            raw_frames.append((cur, sal))
            try:
                blk = cur.block()
                while blk is not None and not blk.is_global and not blk.is_static:
                    for sym in blk:
                        if sym.is_variable or sym.is_argument:
                            try:
                                v = sym.value(cur)
                                if v.address is not None:
                                    known_addrs.add(int(v.address))
                            except Exception:
                                pass
                    blk = blk.superblock
            except Exception:
                pass
        cur = cur.older()

    if not raw_frames:
        return True

    heap = {}
    frames_out = []
    for cur_f, sal in reversed(raw_frames):
        locals_out = {}
        try:
            blk = cur_f.block()
            seen = set()
            while blk is not None and not blk.is_global and not blk.is_static:
                for sym in blk:
                    if (sym.is_variable or sym.is_argument) and sym.name not in seen:
                        seen.add(sym.name)
                        if len(locals_out) >= MAX_LOCALS:
                            break
                        try:
                            encoded = encode_value(sym.value(cur_f), known_addrs, heap)
                            locals_out[sym.name[:64]] = encoded
                        except Exception:
                            locals_out[sym.name[:64]] = {
                                "kind": "opaque",
                                "type_name": "unreadable",
                            }
                blk = blk.superblock
        except Exception:
            pass
        frames_out.append({
            "name": (cur_f.name() or "<fn>")[:64],
            "line": max(1, int(sal.line)),
            "locals": locals_out,
        })

    step = {
        "index": len(steps),
        "event": event_name,
        "line": frames_out[-1]["line"],
        "depth": len(frames_out),
        "frames": frames_out,
        "heap": heap,
        "stdout_delta": read_stdout_delta(),
    }
    raw = json.dumps(step, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if actual_bytes + len(raw) > MAX_BYTES:
        truncated_reason = "trace_truncated"
        return False
    actual_bytes += len(raw)
    steps.append(step)
    return True

gdb.execute("set pagination off", to_string=True)
gdb.execute("set confirm off", to_string=True)
gdb.execute("set print elements 16", to_string=True)
gdb.execute("set follow-fork-mode parent", to_string=True)
gdb.execute("set disable-randomization on", to_string=True)

try:
    MallocBP("malloc", internal=True)
    CallocBP("calloc", internal=True)
    FreeBP("free", internal=True)
except Exception:
    pass

status = "succeeded"
error_info = None
try:
    gdb.execute(f"break {os.path.basename(SRC_NAME)}:main", to_string=True)
except Exception:
    gdb.execute("break main", to_string=True)

try:
    stdin_path = CFG["stdin_file"]
    gdb.execute(f"run < {stdin_path} > {STDOUT_FILE}", to_string=True)
    while True:
        try:
            f = gdb.newest_frame()
        except gdb.error:
            break
        sal = f.find_sal()
        if not in_student_src(sal):
            try:
                gdb.execute("finish", to_string=True)
            except gdb.error:
                break
            continue
        if not snapshot("line"):
            status = truncated_reason or "trace_truncated"
            break
        try:
            gdb.execute("step", to_string=True)
        except gdb.error:
            break
except gdb.error as exc:
    msg = str(exc)
    if "exited normally" not in msg.lower():
        if "exited with code" in msg.lower():
            status = "failed"
            last_line = steps[-1]["line"] if steps else 1
            error_info = {"type": "RuntimeExit", "message": msg[:240], "line": last_line}
        elif "SIG" in msg or "received signal" in msg.lower():
            status = "failed"
            last_line = steps[-1]["line"] if steps else 1
            error_info = {"type": "Signal", "message": msg[:240], "line": last_line}

payload = {
    "trace_schema_version": 1,
    "language": "c",
    "status": status,
    "truncated": truncated_reason is not None,
    "truncation_reason": truncated_reason,
    "step_count": len(steps),
    "steps": steps,
    "error": error_info,
}
with open(OUT_JSON, "w", encoding="utf-8") as fh:
    json.dump(payload, fh, separators=(",", ":"), allow_nan=False)
gdb.execute("quit", to_string=True)
"""


def _build_empty_trace(status: str, error: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "trace_schema_version": TRACE_SCHEMA_VERSION,
        "language": "c",
        "status": status,
        "truncated": False,
        "truncation_reason": None,
        "step_count": 0,
        "steps": [],
        "error": error,
    }


def run_c_source(
    source_code: str,
    stdin_text: str,
    *,
    capture_trace: bool,
    limits: CTraceLimits | None = None,
) -> tuple[dict[str, Any], str, str, int]:
    """Compile and run/trace C source strictly inside the sandbox container.

    Returns ``(trace_payload, stdout_str, stderr_str, exit_code)``.
    """
    lim = limits or CTraceLimits()
    gcc_bin = shutil.which("gcc")
    if gcc_bin is None:
        msg = "C compiler (gcc) is not installed in this sandbox image."
        return (
            _build_empty_trace(
                "sandbox_error", {"type": "ToolchainUnavailable", "message": msg, "line": 1}
            ),
            "",
            msg + "\n",
            3,
        )

    work, cleanup_dir = _work_dir()
    src_path = work / "student.c"
    bin_path = work / "student"
    stdin_path = work / "stdin.txt"
    stdout_path = work / "stdout.txt"
    trace_out = work / "trace.json"
    gdb_script = work / "kikiza_gdb_trace.py"
    gdb_cfg = work / "kikiza_gdb_cfg.json"

    try:
        src_path.write_text(source_code, encoding="utf-8")
        stdin_path.write_text(stdin_text, encoding="utf-8")
        stdout_path.write_bytes(b"")

        try:
            comp = subprocess.run(  # noqa: S603
                [
                    gcc_bin,
                    "-g",
                    "-O0",
                    "-std=c11",
                    "-Wall",
                    "-Wextra",
                    "-fno-omit-frame-pointer",
                    "-o",
                    str(bin_path),
                    str(src_path),
                ],
                capture_output=True,
                text=True,
                timeout=lim.compile_timeout_seconds,
                check=False,
            )
        except subprocess.TimeoutExpired:
            err = {"type": "CompileTimeout", "message": "C compilation timed out.", "line": 1}
            return _build_empty_trace("timed_out", err), "", "Compilation timed out.\n", 124

        if comp.returncode != 0:
            err = _parse_compile_error(comp.stderr)
            return (
                _build_empty_trace("failed", err),
                "",
                comp.stderr[: lim.max_output_bytes],
                1,
            )

        gdb_bin = shutil.which("gdb")
        if capture_trace and gdb_bin is not None:
            gdb_script.write_text(_GDB_TRACE_SCRIPT, encoding="utf-8")
            gdb_cfg.write_text(
                json.dumps(
                    {
                        "src_path": str(src_path),
                        "trace_out": str(trace_out),
                        "stdout_file": str(stdout_path),
                        "stdin_file": str(stdin_path),
                        "max_steps": lim.max_steps,
                        "max_trace_bytes": lim.max_trace_bytes,
                        "max_wall_seconds": lim.max_wall_seconds,
                    }
                ),
                encoding="utf-8",
            )
            env = {**os.environ, "KIKIZA_GDB_CFG": str(gdb_cfg)}
            try:
                proc = subprocess.run(  # noqa: S603
                    [gdb_bin, "-q", "-nx", "-batch", "-x", str(gdb_script), str(bin_path)],
                    capture_output=True,
                    text=True,
                    timeout=lim.max_wall_seconds + 2.0,
                    env=env,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                err = {
                    "type": "TimeoutError",
                    "message": "C trace exceeded wall-clock limit.",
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
                        return trace_data, out_text, comp.stderr[:1024], code
            # If GDB couldn't produce trace JSON, report honest stderr without claiming steps.
            return (
                _build_empty_trace(
                    "failed", {"type": "TracerError", "message": "GDB trace unavailable", "line": 1}
                ),
                out_text,
                proc.stderr[: lim.max_output_bytes],
                1,
            )

        # mode="run" (or trace fallback when gdb isn't installed in minimal image).
        start = time.monotonic()
        try:
            run_proc = subprocess.run(  # noqa: S603
                [str(bin_path)],
                input=stdin_text,
                capture_output=True,
                text=True,
                timeout=lim.max_wall_seconds,
                check=False,
            )
        except subprocess.TimeoutExpired:
            err = {
                "type": "TimeoutError",
                "message": "C execution exceeded wall-clock limit.",
                "line": 1,
            }
            return _build_empty_trace("timed_out", err), "", "Execution timed out.\n", 124

        _ = int((time.monotonic() - start) * 1000)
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
