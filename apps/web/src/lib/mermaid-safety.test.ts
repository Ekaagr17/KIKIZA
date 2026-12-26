import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  stripUnsafeSvgConstructs,
  validateMermaidSource,
} from "./mermaid-safety.ts";

describe("validateMermaidSource", () => {
  it("accepts safe supported diagram types", () => {
    assert.equal(
      validateMermaidSource("flowchart TD\n  A[Start] --> B[End]").ok,
      true,
    );
    assert.equal(
      validateMermaidSource("sequenceDiagram\n  A->>B: hello").ok,
      true,
    );
    assert.equal(
      validateMermaidSource("erDiagram\n  USER ||--o{ NOTE : owns").ok,
      true,
    );
  });

  it("rejects empty, oversized, unsupported, and active-content sources", () => {
    assert.equal(validateMermaidSource("").ok, false);
    assert.equal(validateMermaidSource('pie\n  "a": 1').ok, false);
    assert.equal(
      validateMermaidSource("flowchart TD\n  A[<script>alert(1)</script>]").ok,
      false,
    );
    assert.equal(
      validateMermaidSource('flowchart TD\n  click A "javascript:alert(1)"').ok,
      false,
    );
    assert.equal(
      validateMermaidSource("flowchart TD\n  A[x]".repeat(2000)).ok,
      false,
    );
  });
});

describe("stripUnsafeSvgConstructs", () => {
  it("removes script, foreignObject, iframe, inline handlers, and javascript hrefs", () => {
    const hostile =
      "<svg><script>alert(1)</script><foreignObject><div>xss</div></foreignObject>" +
      '<iframe src="https://evil.example"></iframe>' +
      '<g onclick="alert(2)" onload=\'evil()\'><a href="javascript:alert(3)" xlink:href="javascript:alert(4)">x</a>' +
      "<rect width='10' height='10'/></g></svg>";
    const clean = stripUnsafeSvgConstructs(hostile);
    assert.doesNotMatch(clean, /<script/i);
    assert.doesNotMatch(clean, /<foreignObject/i);
    assert.doesNotMatch(clean, /<iframe/i);
    assert.doesNotMatch(clean, /onclick|onload/i);
    assert.doesNotMatch(clean, /javascript:/i);
    assert.match(clean, /<rect width='10' height='10'\/>/);
  });
});
