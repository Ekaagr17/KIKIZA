"""Compile-check Java lab snippets with a reproducible JDK (`javac`).

Supports:
- Default CI mode (no UPES data): compiles an embedded generic Java OOP smoke fixture
  to prove the runner's JDK toolchain works reproducibly.
- Optional ``--bundle-lessons <path>`` mode (local-only, git-ignored): extracts fenced
  Java code blocks from a private lessons JSON and reports compiled/skipped/failed counts.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

_SMOKE_JAVA = """public class PraxisJavaSmoke {
    private final int value;
    public PraxisJavaSmoke(int value) { this.value = value; }
    public int doubled() { return value * 2; }
    public static void main(String[] args) {
        PraxisJavaSmoke s = new PraxisJavaSmoke(21);
        if (s.doubled() != 42) { throw new IllegalStateException("Unexpected result"); }
        System.out.println("ok:" + s.doubled());
    }
}
"""

_JAVA_FENCE_RE = re.compile(r"```java\s*\r?\n(.*?)```", re.DOTALL | re.IGNORECASE)
_PUBLIC_CLASS_RE = re.compile(
    r"\bpublic\s+(?:final\s+)?(?:class|interface|enum|record)\s+([A-Za-z_]\w*)"
)


def _check_jdk() -> str | None:
    return shutil.which("javac")


def _collect_java_texts(obj: object, out: list[str]) -> None:
    if isinstance(obj, str) and "```java" in obj.lower():
        out.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect_java_texts(v, out)
    elif isinstance(obj, list):
        for item in obj:
            _collect_java_texts(item, out)


def run_smoke_check(javac: str) -> dict[str, object]:
    with tempfile.TemporaryDirectory(prefix="praxis-java-smoke-") as tmp:
        src = Path(tmp) / "PraxisJavaSmoke.java"
        src.write_text(_SMOKE_JAVA, encoding="utf-8")
        # Fixed argv invocation of javac on a temp file; no shell=True.
        proc = subprocess.run(  # noqa: S603
            [javac, "-Xlint:all", "-Werror", str(src)],
            capture_output=True,
            text=True,
            check=False,
        )
        return {
            "mode": "smoke",
            "status": "PASSED" if proc.returncode == 0 else "FAILED",
            "returncode": proc.returncode,
            "stderr": proc.stderr.strip(),
        }


def run_bundle_check(javac: str, lessons_path: Path) -> dict[str, object]:
    data = json.loads(lessons_path.read_text(encoding="utf-8"))
    lessons = data.get("lessons", [])
    compiled = 0
    failed: list[dict[str, str]] = []
    skipped_fragments = 0

    with tempfile.TemporaryDirectory(prefix="praxis-java-bundle-") as tmp:
        tmp_path = Path(tmp)
        for ls in lessons:
            lid = str(ls.get("id", "unknown"))
            if "```java" not in json.dumps(ls, ensure_ascii=False).lower():
                continue
            raw_texts: list[str] = []
            _collect_java_texts(ls, raw_texts)
            for idx, txt in enumerate(raw_texts):
                for m in _JAVA_FENCE_RE.finditer(txt):
                    code = m.group(1).strip()
                    cm = _PUBLIC_CLASS_RE.search(code)
                    if not cm:
                        skipped_fragments += 1
                        continue
                    cls_name = cm.group(1)
                    fname = tmp_path / f"{cls_name}.java"
                    fname.write_text(code, encoding="utf-8")
                    # Compile-only (no execution of untrusted snippets) with fixed argv.
                    proc = subprocess.run(  # noqa: S603
                        [javac, "-d", str(tmp_path), str(fname)],
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    if proc.returncode == 0:
                        compiled += 1
                    else:
                        failed.append(
                            {
                                "lesson_id": lid,
                                "block_index": str(idx),
                                "class": cls_name,
                                "error": proc.stderr.strip()[:400],
                            }
                        )
    return {
        "mode": "bundle",
        "status": "PASSED" if not failed else "FAILED",
        "compiled": compiled,
        "skipped_non_standalone_fragments": skipped_fragments,
        "failed": failed,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Java snippets using javac.")
    parser.add_argument("--bundle-lessons", type=Path, default=None)
    args = parser.parse_args()

    javac = _check_jdk()
    if not javac:
        print(
            json.dumps(
                {
                    "status": "ENVIRONMENT_BLOCKED_NO_JDK",
                    "message": (
                        "javac not found on PATH; run in CI java-lab-check job or install JDK 21."
                    ),
                },
                indent=2,
            )
        )
        return 2

    res = (
        run_bundle_check(javac, args.bundle_lessons)
        if args.bundle_lessons
        else run_smoke_check(javac)
    )
    print(json.dumps(res, indent=2))
    return 0 if res["status"] == "PASSED" else 1


if __name__ == "__main__":
    raise SystemExit(main())
