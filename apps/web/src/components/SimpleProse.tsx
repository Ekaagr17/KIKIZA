"use client";

import { useState, type ReactNode } from "react";
import { MathText } from "@/components/MathText";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Safe inline parser for **bold**, *italic*, `code`, and KaTeX math.
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      return (
        <strong key={key}>
          <MathText text={token.slice(2, -2)} />
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return (
        <code key={key} className="inline-code">
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return (
        <em key={key}>
          <MathText text={token.slice(1, -1)} />
        </em>
      );
    }
    return (
      <span key={key}>
        <MathText text={token} />
      </span>
    );
  });
}

function CopyableCodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      style={{
        margin: "0.75rem 0",
        background: "rgba(0,0,0,0.32)",
        borderRadius: "6px",
        border: "1px solid rgba(255,255,255,0.08)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0.35rem 0.75rem",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <span className="mono muted-note" style={{ fontSize: "0.75rem" }}>
          {lang || "code"}
        </span>
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: "0.2rem 0.55rem", fontSize: "0.75rem" }}
          onClick={handleCopy}
          aria-label={`Copy ${lang || "code"} snippet`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre
        className="mono"
        style={{
          margin: 0,
          padding: "0.85rem",
          overflowX: "auto",
          fontSize: "0.84rem",
          lineHeight: 1.55,
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function SimpleProse({ markdown }: { markdown: string }) {
  const segments = markdown.split(/(```[a-zA-Z0-9_+-]*\r?\n[\s\S]*?```)/g);

  return (
    <div className="prose-blocks" style={{ maxWidth: "74ch", lineHeight: 1.7 }}>
      {segments.map((seg, sIdx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const match = /^```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```$/.exec(seg);
          if (match) {
            return (
              <CopyableCodeBlock
                key={`code-${sIdx}`}
                lang={match[1] ?? ""}
                code={(match[2] ?? "").replace(/\r?\n$/, "")}
              />
            );
          }
        }
        const blocks = seg
          .split(/\n\n+/)
          .map((block) => block.trim())
          .filter(Boolean);
        return blocks.map((block, bIdx) => {
          const lines = block.split("\n");
          const isList = lines.every((line) => line.trim().startsWith("- "));
          if (isList) {
            return (
              <ul key={`s-${sIdx}-b-${bIdx}`} className="prose-list">
                {lines.map((line, lIdx) => (
                  <li key={`s-${sIdx}-b-${bIdx}-l-${lIdx}`}>
                    {renderInline(
                      line.trim().slice(2),
                      `s-${sIdx}-b-${bIdx}-l-${lIdx}`,
                    )}
                  </li>
                ))}
              </ul>
            );
          }
          return (
            <p key={`s-${sIdx}-b-${bIdx}`} className="prose-paragraph">
              {renderInline(block.replace(/\n/g, " "), `s-${sIdx}-b-${bIdx}`)}
            </p>
          );
        });
      })}
    </div>
  );
}
