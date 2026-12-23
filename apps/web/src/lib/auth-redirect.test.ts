import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeNextPath } from "./auth-redirect.ts";

describe("safeNextPath open-redirect protection", () => {
  it("allows safe internal relative paths", () => {
    assert.equal(safeNextPath("/progress"), "/progress");
    assert.equal(
      safeNextPath("/learn/topics/binary-search"),
      "/learn/topics/binary-search",
    );
    assert.equal(
      safeNextPath("/account?tab=security"),
      "/account?tab=security",
    );
  });

  it("rejects external, protocol-relative, backslash, and control-char URLs", () => {
    assert.equal(safeNextPath("https://evil.example"), "/progress");
    assert.equal(safeNextPath("//evil.example"), "/progress");
    assert.equal(safeNextPath("/\\evil.example"), "/progress");
    assert.equal(
      safeNextPath("/foo\r\nLocation: https://evil.example"),
      "/progress",
    );
    assert.equal(safeNextPath("javascript:alert(1)"), "/progress");
    assert.equal(
      safeNextPath("/redirect?to=https://evil.example"),
      "/progress",
    );
    assert.equal(safeNextPath(""), "/progress");
    assert.equal(safeNextPath(null), "/progress");
  });
});
