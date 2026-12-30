/// <reference lib="webworker" />

import { runCInBrowser, type LocalExecutionResult } from "./c-interpreter";
import { runJavaInBrowser } from "./java-interpreter";

const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
const PYODIDE_MODULE_URL = `${PYODIDE_INDEX_URL}pyodide.mjs`;

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (k: string, v: unknown) => void;
    delete: (k: string) => void;
  };
}

let pyodidePromise: Promise<PyodideInstance> | null = null;

async function ensurePyodide(
  onStatus: (msg: string) => void,
): Promise<PyodideInstance> {
  if (pyodidePromise) return pyodidePromise;
  onStatus("Loading Python runtime...");
  pyodidePromise = (async () => {
    const mod = (await import(
      /* webpackIgnore: true */ PYODIDE_MODULE_URL
    )) as {
      loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance>;
    };
    return mod.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
  })();
  try {
    return await pyodidePromise;
  } catch (err) {
    pyodidePromise = null;
    throw err;
  }
}

const PY_TRACER_HARNESS = `
import io
import json
import sys
import traceback

MAX_STEPS = 500
MAX_OUT = 65536
MAX_ITEMS = 25

_code = __kikiza_source__
_mode = __kikiza_mode__
_stdin = __kikiza_stdin__

_out_buf = io.StringIO()
_old_out = sys.stdout
_old_err = sys.stderr
_old_in = sys.stdin
sys.stdout = _out_buf
sys.stderr = _out_buf
sys.stdin = io.StringIO(_stdin)

_steps = []
_truncated = False
_last_out_len = 0
_error_info = None
_filename = "<kikiza>"
_obj_ids = {}
_next_oid = 1

def _oid(obj):
    global _next_oid
    k = id(obj)
    if k not in _obj_ids:
        _obj_ids[k] = f"obj_{_next_oid}"
        _next_oid += 1
    return _obj_ids[k]

def _ser(val, heap, depth=0):
    if val is None:
        return {"kind": "none"}
    if isinstance(val, bool):
        return {"kind": "bool", "value": val}
    if isinstance(val, int):
        s = str(val)
        if abs(val) > 2**53:
            return {"kind": "int", "value": s[:64], "truncated": len(s) > 64}
        return {"kind": "int", "value": val}
    if isinstance(val, float):
        if val != val or val in (float("inf"), float("-inf")):
            return {"kind": "float", "value": str(val)}
        return {"kind": "float", "value": val}
    if isinstance(val, str):
        return {"kind": "str", "value": val[:120], "truncated": len(val) > 120}
    if isinstance(val, (list, tuple, set, frozenset)) and depth < 2:
        oid = _oid(val)
        if oid not in heap and len(heap) < 64:
            items = list(val)
            kind = "list" if isinstance(val, list) else "tuple" if isinstance(val, tuple) else "set"
            heap[oid] = {
                "kind": kind,
                "declared_type": type(val).__name__,
                "length": len(items),
                "items": [_ser(x, heap, depth + 1) for x in items[:MAX_ITEMS]],
                "truncated": len(items) > MAX_ITEMS,
            }
        return {"kind": "ref", "id": oid, "declared_type": type(val).__name__, "points_to": oid}
    if isinstance(val, dict) and depth < 2:
        oid = _oid(val)
        if oid not in heap and len(heap) < 64:
            pairs = list(val.items())
            heap[oid] = {
                "kind": "dict",
                "declared_type": "dict",
                "length": len(pairs),
                "entries": [
                    [_ser(k, heap, depth + 1), _ser(v, heap, depth + 1)]
                    for k, v in pairs[:MAX_ITEMS]
                ],
                "truncated": len(pairs) > MAX_ITEMS,
            }
        return {"kind": "ref", "id": oid, "declared_type": "dict", "points_to": oid}
    if callable(val):
        return {"kind": "function", "name": getattr(val, "__name__", "fn")}
    return {"kind": "opaque", "type_name": type(val).__name__}

def _tracer(frame, event, arg):
    global _truncated, _last_out_len
    if frame.f_code.co_filename != _filename:
        return None
    if event not in ("line", "call", "return", "exception"):
        return _tracer
    if len(_steps) >= MAX_STEPS:
        _truncated = True
        return None
    cur_out = _out_buf.getvalue()
    delta = cur_out[_last_out_len:]
    _last_out_len = len(cur_out)

    stack = []
    f = frame
    while f is not None:
        if f.f_code.co_filename == _filename:
            stack.append(f)
        f = f.f_back
    stack.reverse()

    heap = {}
    frames_out = []
    for fr in stack[:32]:
        loc = {}
        for k, v in list(fr.f_locals.items())[:32]:
            if k.startswith("__") and k.endswith("__"):
                continue
            loc[str(k)] = _ser(v, heap)
        frames_out.append({"name": fr.f_code.co_name, "line": fr.f_lineno, "locals": loc})

    step = {
        "index": len(_steps),
        "event": event,
        "line": frame.f_lineno,
        "depth": len(frames_out),
        "frames": frames_out,
        "heap": heap,
        "stdout_delta": delta[:4096],
    }
    if event == "return":
        step["return_value"] = _ser(arg, heap)
    elif event == "exception" and isinstance(arg, tuple) and len(arg) >= 2:
        step["exception"] = {
            "type": getattr(arg[0], "__name__", "Exception"),
            "message": str(arg[1])[:240],
            "line": frame.f_lineno,
        }
    _steps.append(step)
    return _tracer

try:
    compiled = compile(_code, _filename, "exec")
    ns = {"__name__": "__main__"}
    if _mode == "trace":
        sys.settrace(_tracer)
    exec(compiled, ns)
except Exception as exc:
    _error_info = {
        "type": type(exc).__name__,
        "message": str(exc)[:400],
    }
    traceback.print_exc(file=_out_buf)
finally:
    sys.settrace(None)
    sys.stdout = _old_out
    sys.stderr = _old_err
    sys.stdin = _old_in

_stdout_final = _out_buf.getvalue()[:MAX_OUT]
_trace_obj = None
if _mode == "trace":
    _trace_obj = {
        "trace_schema_version": 1,
        "language": "python",
        "status": "trace_truncated" if _truncated else ("failed" if _error_info else "succeeded"),
        "truncated": _truncated,
        "truncation_reason": f"Step limit ({MAX_STEPS}) reached" if _truncated else None,
        "step_count": len(_steps),
        "error": _error_info,
        "steps": _steps,
    }

json.dumps({
    "status": "trace_truncated" if _truncated else ("failed" if _error_info else "succeeded"),
    "stdout": "" if _error_info else _stdout_final,
    "stderr": _stdout_final if _error_info else "",
    "exitCode": 1 if _error_info else 0,
    "errorSummary": _error_info,
    "trace": _trace_obj,
})
`;

interface WorkerRequest {
  id: number;
  language: "python" | "c" | "java";
  mode: "run" | "trace";
  code: string;
  stdin: string;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, language, mode, code, stdin } = event.data;
  const start = Date.now();
  try {
    let result: LocalExecutionResult;
    if (language === "c") {
      result = runCInBrowser(code, mode);
    } else if (language === "java") {
      result = runJavaInBrowser(code, mode);
    } else {
      const py = await ensurePyodide((status) => {
        self.postMessage({ type: "status", id, status });
      });
      self.postMessage({ type: "status", id, status: "Running Python..." });
      py.globals.set("__kikiza_source__", code);
      py.globals.set("__kikiza_mode__", mode);
      py.globals.set("__kikiza_stdin__", stdin);
      try {
        const rawJson = (await py.runPythonAsync(PY_TRACER_HARNESS)) as string;
        const parsed = JSON.parse(rawJson) as Omit<
          LocalExecutionResult,
          "durationMs"
        >;
        result = { ...parsed, durationMs: Date.now() - start };
      } finally {
        py.globals.delete("__kikiza_source__");
        py.globals.delete("__kikiza_mode__");
        py.globals.delete("__kikiza_stdin__");
      }
    }
    self.postMessage({ type: "result", id, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      type: "result",
      id,
      result: {
        status: "failed",
        stdout: "",
        stderr: `${message}\n`,
        exitCode: 1,
        durationMs: Date.now() - start,
        errorSummary: { type: "RuntimeError", message },
        trace: null,
      } satisfies LocalExecutionResult,
    });
  }
};
