import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseExecutionTrace } from "../trace-replay.ts";
import { runCInBrowser } from "./c-interpreter.ts";
import { runJavaInBrowser } from "./java-interpreter.ts";

describe("local C interpreter & memory tracer", () => {
  it("runs pointers, malloc, printf, and free with dangling pointer tracking", () => {
    const src = `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int a = 10;
    int *p = &a;
    *p = 25;
    int *arr = malloc(3 * sizeof(int));
    arr[0] = 4;
    arr[1] = 8;
    arr[2] = 12;
    printf("%d %d\\n", a, arr[2]);
    free(arr);
    return 0;
}`;
    const res = runCInBrowser(src, "trace");
    assert.equal(res.status, "succeeded");
    assert.equal(res.stdout, "25 12\n");
    assert.equal(res.exitCode, 0);

    const parsed = parseExecutionTrace(res.trace);
    assert.ok(parsed && parsed.steps.length > 5);
    const lastStep = parsed.steps[parsed.steps.length - 1]!;
    assert.equal(lastStep.frames[0]?.locals.a?.kind, "int");
    assert.equal((lastStep.frames[0]?.locals.a as { value: number }).value, 25);
    const arrLocal = lastStep.frames[0]?.locals.arr;
    assert.equal(arrLocal?.freed, true);
    assert.equal(lastStep.heap.obj_1?.freed, true);
  });

  it("reflects edited int a = 99 in live Stack frame and stdout", () => {
    const src = `#include <stdio.h>
int main(void) {
    int a = 99;
    printf("%d\\n", a);
    return 0;
}`;
    const res = runCInBrowser(src, "trace");
    assert.equal(res.status, "succeeded");
    assert.equal(res.stdout, "99\n");
    const parsed = parseExecutionTrace(res.trace);
    assert.ok(parsed);
    const finalFrame = parsed.steps[parsed.steps.length - 1]!.frames[0]!;
    assert.equal((finalFrame.locals.a as { value: number }).value, 99);
  });

  it("supports recursion and returns clean compile errors", () => {
    const rec = runCInBrowser(
      `int fact(int n) {
        if (n <= 1) return 1;
        return n * fact(n - 1);
      }
      int main(void) {
        printf("%d", fact(5));
        return 0;
      }`,
      "trace",
    );
    assert.equal(rec.status, "succeeded");
    assert.equal(rec.stdout, "120");

    const bad = runCInBrowser("int nope(void) { return 0; }", "run");
    assert.equal(bad.status, "failed");
    assert.match(bad.stderr, /missing int main/i);
  });
});

describe("local Java interpreter & memory tracer", () => {
  it("runs object aliasing, array mutation, and System.out.println", () => {
    const src = `class Box {
    int value;
    Box(int value) { this.value = value; }
}

public class Main {
    static void update(Box ref, int[] scores) {
        ref.value = 42;
        scores[1] = 99;
    }

    public static void main(String[] args) {
        Box first = new Box(10);
        Box alias = first;
        int[] scores = {90, 95, 100};
        update(alias, scores);
        System.out.println(first.value + " " + scores[1]);
    }
}`;
    const res = runJavaInBrowser(src, "trace");
    assert.equal(res.status, "succeeded");
    assert.equal(res.stdout, "42 99\n");
    const parsed = parseExecutionTrace(res.trace);
    assert.ok(parsed && parsed.steps.length > 4);
    const last = parsed.steps[parsed.steps.length - 1]!;
    const first = last.frames[0]?.locals.first;
    const alias = last.frames[0]?.locals.alias;
    assert.equal(first?.kind, "ref");
    assert.equal(alias?.points_to, first?.points_to);
  });
});
