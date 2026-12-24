"""Golden-trace & hostile-object tests for the Python 3.14 PEP 669 safe tracer."""

import pathlib
import sys

_SANDBOX_DIR = str(pathlib.Path(__file__).resolve().parents[1] / "sandbox")
if _SANDBOX_DIR not in sys.path:
    sys.path.insert(0, _SANDBOX_DIR)

from tracer import ExecutionTracer, TraceLimits  # noqa: E402


def test_golden_trace_primitives_aliasing_and_call_stack() -> None:
    src = """
def double(xs):
    xs.append(xs[0] * 2)
    return len(xs)

a = [3, 5]
b = a
n = double(b)
"""
    tracer = ExecutionTracer(limits=TraceLimits(max_steps=200))
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] == "succeeded"
    assert res["truncated"] is False
    assert res["trace_schema_version"] == 1
    assert res["language"] == "python"
    assert res["error"] is None

    # Find step inside double() where call depth == 2 and verify PEP 667 function locals!
    deep_steps = [s for s in res["steps"] if s["depth"] >= 2]
    assert len(deep_steps) > 0
    assert any(
        "xs" in s["frames"][-1]["locals"] and s["frames"][-1]["name"] == "double"
        for s in deep_steps
    )
    assert any(
        s["event"] == "return" and s.get("return_value") == {"kind": "int", "value": 3}
        for s in res["steps"]
    )

    # Verify aliasing: a and b share the EXACT SAME synthetic object ID (obj_N).
    final_step = res["steps"][-1]
    top_locals = final_step["frames"][0]["locals"]
    assert top_locals["a"]["kind"] == "ref"
    assert top_locals["b"]["kind"] == "ref"
    assert top_locals["a"]["id"] == top_locals["b"]["id"]
    shared_obj = final_step["heap"][top_locals["a"]["id"]]
    assert shared_obj["kind"] == "list"
    assert shared_obj["length"] == 3
    assert [it["value"] for it in shared_obj["items"]] == [3, 5, 6]


def test_cyclic_container_terminates_cleanly() -> None:
    src = """
x = []
x.append(x)
"""
    tracer = ExecutionTracer()
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] == "succeeded"
    last = res["steps"][-1]
    ref = last["frames"][0]["locals"]["x"]
    assert ref["kind"] == "ref"
    obj = last["heap"][ref["id"]]
    assert obj["items"][0] == {"kind": "ref", "id": ref["id"]}


def test_hostile_objects_never_execute_repr_str_property_or_getattr() -> None:
    src = """
called = []

class Hostile:
    def __repr__(self):
        called.append("repr")
        raise RuntimeError("boom repr")

    def __str__(self):
        called.append("str")
        raise RuntimeError("boom str")

    @property
    def dangerous(self):
        called.append("property")
        raise RuntimeError("boom prop")

    def __getattr__(self, name):
        called.append("getattr:" + name)
        raise RuntimeError("boom getattr")

class HostileList(list):
    def __len__(self):
        called.append("list_len")
        return 999999

    def __getitem__(self, i):
        called.append("list_getitem")
        raise RuntimeError("boom getitem")

class HostileExc(Exception):
    def __str__(self):
        called.append("exc_str")
        raise RuntimeError("boom exc str")

h = Hostile()
hl = HostileList([1, 2])
try:
    raise HostileExc("safe message")
except HostileExc:
    pass
done = len(called)
"""
    tracer = ExecutionTracer()
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] == "succeeded"
    last_locals = res["steps"][-1]["frames"][0]["locals"]
    assert last_locals["done"] == {"kind": "int", "value": 0}
    assert last_locals["h"] == {"kind": "opaque", "type_name": "Hostile"}
    # Subclass of list MUST be treated as opaque (never calling overridden __len__/__getitem__).
    assert last_locals["hl"] == {"kind": "opaque", "type_name": "HostileList"}
    assert any(
        s["event"] == "exception" and s["exception"]["type"] == "HostileExc" for s in res["steps"]
    )


def test_step_budget_truncates_safely() -> None:
    src = """
total = 0
for i in range(1000):
    total += i
"""
    tracer = ExecutionTracer(limits=TraceLimits(max_steps=15))
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] == "trace_truncated"
    assert res["truncated"] is True
    assert res["step_count"] == 15


def test_syntax_error_and_runtime_exception_capture() -> None:
    tracer = ExecutionTracer()
    syn = tracer.run_source("def broken(:\n  pass\n", capture_trace=True)
    assert syn["status"] == "failed"
    assert syn["error"]["type"] == "SyntaxError"

    rt = tracer.run_source("a = 10\nb = 0\nc = a / b\n", capture_trace=True)
    assert rt["status"] == "failed"
    assert rt["error"]["type"] == "ZeroDivisionError"
    assert rt["error"]["line"] == 3
    assert any(s["event"] == "exception" for s in rt["steps"])


def test_hostile_metaclass_traceback_subclasses_and_exc_args() -> None:
    src = """
called = []

class HostileMeta(type):
    def __getattribute__(cls, name):
        if name == "__name__":
            called.append("meta_name")
            raise RuntimeError("boom meta name")
        return super().__getattribute__(name)

    def __repr__(cls):
        called.append("meta_repr")
        raise RuntimeError("boom meta repr")

class BadClass(metaclass=HostileMeta):
    pass

class HostileStr(str):
    def __repr__(self):
        called.append("str_repr")
        raise RuntimeError("boom str_repr")

class HostileDict(dict):
    def items(self):
        called.append("dict_items")
        raise RuntimeError("boom dict_items")

class HostileInt(int):
    def bit_length(self):
        called.append("int_bits")
        raise RuntimeError("boom int_bits")

class HostileArg:
    def __repr__(self):
        called.append("arg_repr")
        raise RuntimeError("boom arg_repr")

    def __str__(self):
        called.append("arg_str")
        raise RuntimeError("boom arg_str")

class HostileTbExc(Exception):
    @property
    def __traceback__(self):
        called.append("tb_prop")
        raise RuntimeError("boom tb_prop")

hs = HostileStr("secret")
hd = HostileDict(a=1)
hi = HostileInt(7)
bc = BadClass()
raise HostileTbExc("ok", HostileArg())
"""
    tracer = ExecutionTracer()
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] == "failed"
    assert res["error"]["type"] == "HostileTbExc"
    assert "<HostileArg>" in res["error"]["message"]
    # Verify NONE of the hostile hooks ran!
    last_locals = res["steps"][-1]["frames"][0]["locals"]
    # Note: called list stays empty across all steps!
    for step in res["steps"]:
        cl = step["frames"][0]["locals"].get("called")
        if cl and cl.get("kind") == "ref":
            assert step["heap"][cl["id"]]["length"] == 0
    assert last_locals["hs"]["kind"] == "opaque"
    assert last_locals["hd"]["kind"] == "opaque"
    assert last_locals["hi"]["kind"] == "opaque"
    assert last_locals["bc"] == {"kind": "opaque", "type_name": "BadClass"}


def test_deep_nesting_huge_int_control_chars_and_byte_budget() -> None:
    import json

    src = """
huge_int = 10 ** 5000
nested = [[[[[[[[[1]]]]]]]]]
big_str = "A" * 500 + "\\x00" + "B" * 50
big_list = ["X" * 100 for _ in range(40)]
"""
    tracer = ExecutionTracer(limits=TraceLimits(max_steps=100, max_trace_bytes=16 * 1024))
    res = tracer.run_source(src, capture_trace=True)
    assert res["status"] in {"succeeded", "trace_truncated"}
    serialized = json.dumps(res, separators=(",", ":"), allow_nan=False)
    assert "\\u0000" not in serialized
    assert "\x00" not in serialized
    # Step payload JSON must strictly obey byte budget.
    steps_bytes = sum(
        len(json.dumps(s, separators=(",", ":"), allow_nan=False).encode("utf-8"))
        for s in res["steps"]
    )
    assert steps_bytes <= 16 * 1024


def test_nested_compile_overflow_returns_failed_not_crash() -> None:
    tracer = ExecutionTracer()
    # Deeply nested parentheses trigger MemoryError/RecursionError/SyntaxError in compile().
    res = tracer.run_source("(" * 500 + "1" + ")" * 500, capture_trace=True)
    assert res["status"] == "failed"
    assert res["error"] is not None
