import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  comparePrediction,
  sanitizeInlineLabel,
  sanitizeUntrustedText,
} from "./sanitize-output.ts";

describe("sanitizeUntrustedText", () => {
  it("strips ANSI CSI, OSC hyperlinks, C0/C1 controls, and BiDi overrides", () => {
    const hostile =
      "\x1b[31mRED\x1b[0m\x1b]8;;https://evil.example\x07click\x1b]8;;\x07" +
      "\x00null\x07bell\x7fdel\u202Ereverse\u2066iso\u2069\tkept\nline2";
    const res = sanitizeUntrustedText(hostile);
    assert.equal(res.strippedControls, true);
    assert.equal(res.truncated, false);
    assert.equal(res.text.includes("\x1b"), false);
    assert.equal(res.text.includes("\x00"), false);
    assert.equal(res.text.includes("\x7f"), false);
    assert.equal(res.text.includes("\u202E"), false);
    assert.equal(res.text.includes("\u2066"), false);
    assert.equal(res.text, "REDclicknullbelldelreverseiso\tkept\nline2");
  });

  it("preserves literal HTML/SVG payloads without mutating them (React escapes text nodes)", () => {
    const xss = '<img src=x onerror="alert(1)"><svg onload=alert(2)>';
    const res = sanitizeUntrustedText(xss);
    assert.equal(res.text, xss);
  });

  it("truncates oversized strings safely on UTF-8 boundaries", () => {
    const big = "🚀".repeat(50);
    const res = sanitizeUntrustedText(big, { maxBytes: 70 });
    assert.equal(res.truncated, true);
    assert.equal(res.text.includes("display truncated"), true);
    assert.equal(res.text.includes("\uFFFD"), false);
  });

  it("collapses newlines on inline labels", () => {
    assert.equal(sanitizeInlineLabel("fn\nname\x1b[31m!"), "fnname!");
  });

  it("returns empty output safely for non-string input", () => {
    assert.deepEqual(sanitizeUntrustedText({ evil: true }), {
      text: "",
      truncated: false,
      strippedControls: false,
    });
  });
});

describe("comparePrediction", () => {
  it("matches output ignoring CRLF and trailing whitespace", () => {
    const res = comparePrediction("1  \r\n2\t\r\n", "1\n2\n");
    assert.equal(res.matched, true);
  });

  it("reports first differing line on mismatch", () => {
    const res = comparePrediction("alpha\nbeta\n", "alpha\ngamma\ndelta\n");
    assert.equal(res.matched, false);
    assert.match(res.explanation, /line 2/i);
    assert.match(res.explanation, /2 lines/i);
    assert.match(res.explanation, /3 lines/i);
  });
});
