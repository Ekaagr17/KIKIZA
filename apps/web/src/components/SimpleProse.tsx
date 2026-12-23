"use client";

import type { ReactNode } from "react";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Safe inline parser for **bold**, *italic*, and `code` — zero dangerouslySetInnerHTML.
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={key}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return (
        <code key={key} className="inline-code">
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return <em key={key}>{token.slice(1, -1)}</em>;
    }
    return <span key={key}>{token}</span>;
  });
}

export function SimpleProse({ markdown }: { markdown: string }) {
  const blocks = markdown.split(/\n\n+/).map((block) => block.trim());

  return (
    <div className="prose-blocks">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n");
        const isList = lines.every((line) => line.trim().startsWith("- "));
        if (isList) {
          return (
            <ul key={`b-${bIdx}`} className="prose-list">
              {lines.map((line, lIdx) => (
                <li key={`b-${bIdx}-l-${lIdx}`}>
                  {renderInline(line.trim().slice(2), `b-${bIdx}-l-${lIdx}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={`b-${bIdx}`} className="prose-paragraph">
            {renderInline(block.replace(/\n/g, " "), `b-${bIdx}`)}
          </p>
        );
      })}
    </div>
  );
}
