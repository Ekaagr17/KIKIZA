"""Bounded, side-effect-free Python 3.14 PEP 669 (sys.monitoring) execution tracer.

Security invariants:
- Dispatches strictly by exact ``type(val)`` identity (never ``isinstance``).
- NEVER calls ``__repr__``, ``__str__``, ``@property``, ``getattr``, or ``len`` on
  arbitrary student-defined classes or subclasses.
- Tracks container identity using synthetic IDs (``obj_1``, ``obj_2``, ...) for aliasing
  and cycle detection — never exposes raw memory addresses via ``id()``.
- Checks wall-clock, step count, and approximate byte budgets BEFORE serializing each step.
"""

from __future__ import annotations

import contextlib
import json
import math
import sys
import time
import types
from dataclasses import dataclass
from typing import Any

USER_FILENAME = "<student.py>"
TRACE_SCHEMA_VERSION = 1

_TOOL_ID = sys.monitoring.DEBUGGER_ID
# PEP 667 (Python 3.13+): function frame.f_locals returns sealed FrameLocalsProxy (not dict).
_FRAME_LOCALS_PROXY_TYPE = type((lambda: sys._getframe().f_locals)())
_SKIP_NAMES = frozenset(
    {
        "__builtins__",
        "__name__",
        "__doc__",
        "__package__",
        "__loader__",
        "__spec__",
        "__file__",
        "__cached__",
    }
)
_PRIMITIVE_EXC_TYPES = (str, int, float, bool, type(None))


@dataclass(slots=True)
class TraceLimits:
    max_steps: int = 500
    max_trace_bytes: int = 512 * 1024
    max_wall_seconds: float = 2.5
    max_container_depth: int = 6
    max_container_items: int = 25
    max_str_len: int = 120
    max_frames: int = 32


class TraceLimitExceeded(BaseException):
    """Internal control exception raised when wall-clock/step/byte budget expires."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def _safe_str(value: str, max_len: int) -> str:
    cleaned = value.replace("\x00", "")
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[:max_len] + "…(truncated)"


def _safe_float(value: float) -> float | str:
    if math.isnan(value):
        return "NaN"
    if math.isinf(value):
        return "Infinity" if value > 0 else "-Infinity"
    return value


def _safe_type_name(obj: Any) -> str:
    cls = type(obj)
    try:
        name = type.__getattribute__(cls, "__name__")
    except Exception:
        return "object"
    if type(name) is str:
        return _safe_str(name, 64)
    return "object"


def _safe_exception_message(exc: BaseException, max_len: int) -> str:
    # Never call str(exc) or repr(exc) on arbitrary custom exceptions!
    try:
        args = BaseException.args.__get__(exc, BaseException)
    except Exception:
        return ""
    if type(args) is not tuple or not args:
        return ""
    parts: list[str] = []
    for item in args[:3]:
        item_type = type(item)
        if item_type is str:
            parts.append(_safe_str(item, max_len))
        elif item_type in _PRIMITIVE_EXC_TYPES:
            parts.append(str(item))
        else:
            parts.append(f"<{_safe_type_name(item)}>")
    return _safe_str(" ".join(parts), max_len)


class SafeSerializer:
    """Exact-type bounded serializer emitting flat synthetic heap objects for aliasing."""

    def __init__(self, limits: TraceLimits) -> None:
        self._limits = limits
        self._id_map: dict[int, str] = {}
        self._heap: dict[str, dict[str, Any]] = {}
        self._next_id = 1

    def snapshot_reset_per_step(self) -> dict[str, dict[str, Any]]:
        self._id_map = {}
        self._heap = {}
        self._next_id = 1
        return self._heap

    def _alloc_id(self, raw_id: int) -> str:
        existing = self._id_map.get(raw_id)
        if existing is not None:
            return existing
        oid = f"obj_{self._next_id}"
        self._next_id += 1
        self._id_map[raw_id] = oid
        return oid

    def encode(self, value: Any, depth: int = 0) -> Any:
        val_type = type(value)

        if value is None:
            return {"kind": "none"}
        if val_type is bool:
            return {"kind": "bool", "value": value}
        if val_type is int:
            # Cap giant arbitrary-precision ints (e.g. 10**100000) cleanly without str DoS.
            if value.bit_length() > 1024:
                return {
                    "kind": "int",
                    "value": f"<int ~{value.bit_length()} bits>",
                    "truncated": True,
                }
            return {"kind": "int", "value": value}
        if val_type is float:
            return {"kind": "float", "value": _safe_float(value)}
        if val_type is str:
            return {
                "kind": "str",
                "value": _safe_str(value, self._limits.max_str_len),
                "truncated": len(value) > self._limits.max_str_len,
            }
        if val_type is bytes:
            preview = bytes.__getitem__(value, slice(0, 32))
            return {
                "kind": "bytes",
                "value": preview.hex(),
                "length": len(value),
                "truncated": len(value) > 32,
            }

        if depth >= self._limits.max_container_depth:
            return {"kind": "truncated", "type_name": _safe_type_name(value)}

        if val_type is list:
            raw_id = id(value)
            if raw_id in self._id_map:
                return {"kind": "ref", "id": self._id_map[raw_id]}
            oid = self._alloc_id(raw_id)
            total = list.__len__(value)
            entry: dict[str, Any] = {
                "kind": "list",
                "length": total,
                "items": [],
                "truncated": False,
            }
            self._heap[oid] = entry
            cap = min(total, self._limits.max_container_items)
            entry["items"] = [
                self.encode(list.__getitem__(value, i), depth + 1) for i in range(cap)
            ]
            entry["truncated"] = total > cap
            return {"kind": "ref", "id": oid}

        if val_type is tuple:
            raw_id = id(value)
            if raw_id in self._id_map:
                return {"kind": "ref", "id": self._id_map[raw_id]}
            oid = self._alloc_id(raw_id)
            total = tuple.__len__(value)
            entry = {"kind": "tuple", "length": total, "items": [], "truncated": False}
            self._heap[oid] = entry
            cap = min(total, self._limits.max_container_items)
            entry["items"] = [
                self.encode(tuple.__getitem__(value, i), depth + 1) for i in range(cap)
            ]
            entry["truncated"] = total > cap
            return {"kind": "ref", "id": oid}

        if val_type is dict:
            raw_id = id(value)
            if raw_id in self._id_map:
                return {"kind": "ref", "id": self._id_map[raw_id]}
            oid = self._alloc_id(raw_id)
            total = dict.__len__(value)
            entry = {"kind": "dict", "length": total, "entries": [], "truncated": False}
            self._heap[oid] = entry
            pairs: list[list[Any]] = []
            for idx, (k, v) in enumerate(dict.items(value)):
                if idx >= self._limits.max_container_items:
                    entry["truncated"] = True
                    break
                pairs.append([self.encode(k, depth + 1), self.encode(v, depth + 1)])
            entry["entries"] = pairs
            return {"kind": "ref", "id": oid}

        if val_type is set or val_type is frozenset:
            raw_id = id(value)
            if raw_id in self._id_map:
                return {"kind": "ref", "id": self._id_map[raw_id]}
            oid = self._alloc_id(raw_id)
            total = set.__len__(value) if val_type is set else frozenset.__len__(value)
            entry = {
                "kind": "set" if val_type is set else "frozenset",
                "length": total,
                "items": [],
                "truncated": False,
            }
            self._heap[oid] = entry
            items: list[Any] = []
            iterator = set.__iter__(value) if val_type is set else frozenset.__iter__(value)
            for idx, item in enumerate(iterator):
                if idx >= self._limits.max_container_items:
                    entry["truncated"] = True
                    break
                items.append(self.encode(item, depth + 1))
            entry["items"] = items
            return {"kind": "ref", "id": oid}

        if val_type is types.FunctionType:
            # Read FunctionType's C-level getset descriptor directly (never hits arbitrary hooks).
            name = types.FunctionType.__dict__["__name__"].__get__(value, types.FunctionType)
            return {
                "kind": "function",
                "name": _safe_str(name, 64) if type(name) is str else "function",
            }

        # Any custom class, subclass, property proxy, module, or C extension -> opaque descriptor.
        return {"kind": "opaque", "type_name": _safe_type_name(value)}


class ExecutionTracer:
    """PEP 669 ``sys.monitoring`` tracer scoped exclusively to ``<student.py>``."""

    def __init__(self, limits: TraceLimits | None = None, stdout_getter: Any = None) -> None:
        self.limits = limits or TraceLimits()
        self._stdout_getter = stdout_getter
        self._serializer = SafeSerializer(self.limits)
        self.steps: list[dict[str, Any]] = []
        self.truncated_reason: str | None = None
        self.error_summary: dict[str, Any] | None = None
        self._start_time = 0.0
        self._actual_bytes = 0
        self._last_stdout_len = 0
        self._in_tracer = False

    def _check_budget(self) -> None:
        if len(self.steps) >= self.limits.max_steps:
            self.truncated_reason = "trace_truncated"
            raise TraceLimitExceeded("trace_truncated")
        if self._actual_bytes >= self.limits.max_trace_bytes:
            self.truncated_reason = "trace_truncated"
            raise TraceLimitExceeded("trace_truncated")
        if time.monotonic() - self._start_time > self.limits.max_wall_seconds:
            self.truncated_reason = "timed_out"
            raise TraceLimitExceeded("timed_out")

    def _collect_frames(
        self, top_frame: types.FrameType
    ) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], int]:
        heap = self._serializer.snapshot_reset_per_step()
        frames: list[dict[str, Any]] = []
        cur: types.FrameType | None = top_frame
        depth = 0
        while cur is not None and depth < self.limits.max_frames:
            if cur.f_code.co_filename == USER_FILENAME:
                locals_out: dict[str, Any] = {}
                raw_locals = cur.f_locals
                raw_type = type(raw_locals)
                if raw_type is dict:
                    local_items: Any = dict.items(raw_locals)
                elif raw_type is _FRAME_LOCALS_PROXY_TYPE:
                    local_items = _FRAME_LOCALS_PROXY_TYPE.items(raw_locals)
                else:
                    local_items = ()
                for idx, (k, v) in enumerate(local_items):
                    if idx >= self.limits.max_container_items:
                        break
                    if type(k) is not str or k in _SKIP_NAMES or k.startswith("__"):
                        continue
                    locals_out[_safe_str(k, 64)] = self._serializer.encode(v, 0)
                frames.append(
                    {
                        "name": _safe_str(cur.f_code.co_name, 64),
                        "line": cur.f_lineno,
                        "locals": locals_out,
                    }
                )
                depth += 1
            cur = cur.f_back
        frames.reverse()
        return frames, heap, len(frames)

    def _stdout_delta(self) -> str:
        if self._stdout_getter is None:
            return ""
        text = self._stdout_getter()
        if type(text) is not str or len(text) <= self._last_stdout_len:
            return ""
        delta = text[self._last_stdout_len :]
        self._last_stdout_len = len(text)
        return _safe_str(delta, 1024)

    def _record(
        self,
        event: str,
        code: types.CodeType,
        *,
        lineno_hint: int | None = None,
        retval: Any = None,
        has_retval: bool = False,
        exc: BaseException | None = None,
        allow_disable: bool = True,
    ) -> Any:
        if self._in_tracer:
            return None
        if code.co_filename != USER_FILENAME:
            return sys.monitoring.DISABLE if allow_disable else None

        self._in_tracer = True
        try:
            self._check_budget()
            top = sys._getframe(2)
            frames, heap, call_depth = self._collect_frames(top)
            lineno = lineno_hint if lineno_hint is not None else top.f_lineno

            step: dict[str, Any] = {
                "index": len(self.steps),
                "event": event,
                "line": lineno,
                "depth": call_depth,
                "frames": frames,
                "heap": heap,
                "stdout_delta": self._stdout_delta(),
            }
            if has_retval:
                step["return_value"] = self._serializer.encode(retval, 0)
            if exc is not None:
                step["exception"] = {
                    "type": _safe_type_name(exc),
                    "message": _safe_exception_message(exc, self.limits.max_str_len),
                    "line": lineno,
                }
            # Measure actual serialized UTF-8 JSON size so nested containers cannot bypass budget.
            step_bytes = len(
                json.dumps(step, separators=(",", ":"), allow_nan=False).encode("utf-8")
            )
            if self._actual_bytes + step_bytes > self.limits.max_trace_bytes:
                self.truncated_reason = "trace_truncated"
                raise TraceLimitExceeded("trace_truncated")
            self._actual_bytes += step_bytes
            self.steps.append(step)
            return None
        finally:
            self._in_tracer = False

    def _on_line(self, code: types.CodeType, line_number: int) -> Any:
        return self._record("line", code, lineno_hint=line_number)

    def _on_py_start(self, code: types.CodeType, _offset: int) -> Any:
        return self._record("call", code)

    def _on_py_return(self, code: types.CodeType, _offset: int, retval: Any) -> Any:
        return self._record("return", code, retval=retval, has_retval=True)

    def _on_raise(self, code: types.CodeType, _offset: int, exception: BaseException) -> Any:
        if isinstance(exception, TraceLimitExceeded):
            return None
        # PEP 669 forbids returning DISABLE from global RAISE events.
        return self._record("exception", code, exc=exception, allow_disable=False)

    def run_source(self, source_code: str, *, capture_trace: bool = True) -> dict[str, Any]:
        """Compile and run ``source_code`` under PEP 669 monitoring.

        NOTE: Must ONLY be called inside an isolated disposable sandbox container.
        """
        self._start_time = time.monotonic()
        self.steps = []
        self.truncated_reason = None
        self.error_summary = None
        self._last_stdout_len = 0
        self._actual_bytes = 0

        try:
            compiled = compile(source_code, USER_FILENAME, "exec")
        except SyntaxError as exc:
            self.error_summary = {
                "type": "SyntaxError",
                "message": _safe_str(exc.msg or "Invalid syntax", self.limits.max_str_len),
                "line": exc.lineno or 1,
            }
            return self._build_result(status="failed")
        except (RecursionError, MemoryError) as exc:
            self.error_summary = {
                "type": _safe_type_name(exc),
                "message": "Source code exceeded compile limits",
                "line": 1,
            }
            return self._build_result(status="failed")

        user_globals: dict[str, Any] = {"__name__": "__main__"}
        events = (
            sys.monitoring.events.LINE
            | sys.monitoring.events.PY_START
            | sys.monitoring.events.PY_RETURN
            | sys.monitoring.events.RAISE
        )

        if capture_trace:
            with contextlib.suppress(ValueError):
                sys.monitoring.free_tool_id(_TOOL_ID)
            sys.monitoring.use_tool_id(_TOOL_ID, "kikiza_tracer")
            sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.LINE, self._on_line)
            sys.monitoring.register_callback(
                _TOOL_ID, sys.monitoring.events.PY_START, self._on_py_start
            )
            sys.monitoring.register_callback(
                _TOOL_ID, sys.monitoring.events.PY_RETURN, self._on_py_return
            )
            sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.RAISE, self._on_raise)
            sys.monitoring.set_events(_TOOL_ID, events)

        status = "succeeded"
        try:
            exec(compiled, user_globals, user_globals)  # noqa: S102
        except TraceLimitExceeded as exc:
            status = exc.reason
        except Exception as exc:
            status = "failed"
            # Read C-level BaseException.__traceback__ descriptor to avoid hostile properties.
            tb = BaseException.__traceback__.__get__(exc, BaseException)
            err_line = 1
            while type(tb) is types.TracebackType:
                if tb.tb_frame.f_code.co_filename == USER_FILENAME:
                    err_line = tb.tb_lineno
                tb = tb.tb_next
            self.error_summary = {
                "type": _safe_type_name(exc),
                "message": _safe_exception_message(exc, self.limits.max_str_len),
                "line": err_line,
            }
        finally:
            if capture_trace:
                sys.monitoring.set_events(_TOOL_ID, sys.monitoring.events.NO_EVENTS)
                sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.LINE, None)
                sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.PY_START, None)
                sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.PY_RETURN, None)
                sys.monitoring.register_callback(_TOOL_ID, sys.monitoring.events.RAISE, None)
                sys.monitoring.free_tool_id(_TOOL_ID)

        if self.truncated_reason is not None and status == "succeeded":
            status = self.truncated_reason
        return self._build_result(status=status)

    def _build_result(self, *, status: str) -> dict[str, Any]:
        return {
            "trace_schema_version": TRACE_SCHEMA_VERSION,
            "language": "python",
            "status": status,
            "truncated": self.truncated_reason is not None,
            "truncation_reason": self.truncated_reason,
            "step_count": len(self.steps),
            "steps": self.steps,
            "error": self.error_summary,
        }
