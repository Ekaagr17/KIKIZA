"use client";

import { useMemo, useState, type ReactNode } from "react";
import { MathText } from "@/components/MathText";
import { MermaidDiagram } from "@/components/MermaidDiagram";
import {
  parseLessonBlockContent,
  type WorkedExampleItem,
} from "@/lib/lesson-content-parser";
import styles from "./StructuredLessonContent.module.css";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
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

function CopyableCode({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.codeWrap}>
      <div className={styles.codeHeader}>
        <span className={styles.codeLang}>{lang || "code"}</span>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={() => void handleCopy()}
          aria-label={`Copy ${lang || "code"} snippet`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className={styles.codePre}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MarkdownProse({ markdown }: { markdown: string }) {
  const segments = markdown.split(/(```[a-zA-Z0-9_+-]*\r?\n[\s\S]*?```)/g);

  return (
    <div className={styles.prose}>
      {segments.map((seg, sIdx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const match = /^```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```$/.exec(seg);
          if (match) {
            return (
              <CopyableCode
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
          const key = `s-${sIdx}-b-${bIdx}`;
          const lines = block
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === 0) return null;

          // Single or block heading (#, ##, ###, ####)
          const headingMatch = /^(#{1,4})\s+(.+)$/.exec(lines[0]!);
          if (headingMatch && lines.length === 1) {
            const level = headingMatch[1]!.length;
            const content = renderInline(headingMatch[2]!, key);
            if (level <= 2) {
              return (
                <h3 key={key} className={styles.mdH2}>
                  {content}
                </h3>
              );
            }
            if (level === 3) {
              return (
                <h4 key={key} className={styles.mdH3}>
                  {content}
                </h4>
              );
            }
            return (
              <h5 key={key} className={styles.mdH4}>
                {content}
              </h5>
            );
          }

          // Heading followed by body lines in the same chunk.
          if (headingMatch && lines.length > 1) {
            const rest = lines.slice(1).join("\n");
            return (
              <div key={key} className={styles.prose}>
                <h4 className={styles.mdH3}>
                  {renderInline(headingMatch[2]!, `${key}-h`)}
                </h4>
                <MarkdownProse markdown={rest} />
              </div>
            );
          }

          // Unordered bullet list
          if (lines.every((l) => /^[-*•]\s+/.test(l))) {
            return (
              <ul key={key} className={styles.list}>
                {lines.map((line, lIdx) => (
                  <li key={`${key}-u-${lIdx}`}>
                    {renderInline(
                      line.replace(/^[-*•]\s+/, ""),
                      `${key}-u-${lIdx}`,
                    )}
                  </li>
                ))}
              </ul>
            );
          }

          // Ordered numbered list
          if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
            return (
              <ol key={key} className={styles.list}>
                {lines.map((line, lIdx) => (
                  <li key={`${key}-o-${lIdx}`}>
                    {renderInline(
                      line.replace(/^\d+[.)]\s+/, ""),
                      `${key}-o-${lIdx}`,
                    )}
                  </li>
                ))}
              </ol>
            );
          }

          // Blockquote
          if (lines.every((l) => l.startsWith(">"))) {
            const quoteText = lines
              .map((l) => l.replace(/^>\s?/, ""))
              .join(" ");
            return (
              <blockquote key={key} className={styles.blockquote}>
                {renderInline(quoteText, key)}
              </blockquote>
            );
          }

          return (
            <p key={key} className={styles.paragraph}>
              {renderInline(lines.join(" "), key)}
            </p>
          );
        });
      })}
    </div>
  );
}

function WorkedExampleCard({
  example,
  index,
}: {
  example: WorkedExampleItem;
  index?: number;
}) {
  return (
    <div className={styles.card}>
      <h4 className={styles.cardTitle}>
        {example.title ??
          (typeof index === "number"
            ? `Worked Example ${index + 1}`
            : "Worked Example")}
      </h4>

      {example.problem && (
        <div>
          <p className={styles.subSectionLabel}>Problem</p>
          <MarkdownProse markdown={example.problem} />
        </div>
      )}

      {example.code && (
        <CopyableCode code={example.code} lang={example.language ?? "code"} />
      )}

      {example.steps && example.steps.length > 0 && (
        <div>
          <p className={styles.subSectionLabel}>Steps</p>
          <ol className={styles.list}>
            {example.steps.map((step, idx) => (
              <li key={idx}>{renderInline(step, `step-${idx}`)}</li>
            ))}
          </ol>
        </div>
      )}

      {example.solution && (
        <div>
          <p className={styles.subSectionLabel}>Solution</p>
          <MarkdownProse markdown={example.solution} />
        </div>
      )}

      {example.output && (
        <div className={styles.outputBox}>
          <span className={styles.outputLabel}>Output</span>
          <pre className={styles.codePre} style={{ padding: 0 }}>
            <code>{example.output}</code>
          </pre>
        </div>
      )}

      {example.answer && (
        <div className={styles.answerBox}>
          <strong>Answer: </strong>
          {renderInline(example.answer, "answer")}
        </div>
      )}
    </div>
  );
}

export function StructuredLessonContent({
  content,
  title,
  contentKind,
}: {
  content: string;
  title?: string;
  contentKind?: string;
}) {
  const parsed = useMemo(
    () => parseLessonBlockContent(content, { title, contentKind }),
    [content, title, contentKind],
  );

  if (parsed.kind === "example") {
    return (
      <div className={styles.stack}>
        <WorkedExampleCard example={parsed.example} />
      </div>
    );
  }

  if (parsed.kind === "examples_list") {
    return (
      <div className={styles.stack}>
        {parsed.examples.map((ex, idx) => (
          <WorkedExampleCard key={idx} example={ex} index={idx} />
        ))}
      </div>
    );
  }

  if (parsed.kind === "list") {
    if (parsed.variant === "prerequisites") {
      return (
        <details className={styles.disclosure}>
          <summary className={styles.disclosureSummary}>
            <span>Prerequisites</span>
            <span className={styles.disclosureMeta}>
              {parsed.items.length} item{parsed.items.length === 1 ? "" : "s"}
            </span>
          </summary>
          <div className={styles.disclosureBody}>
            <ul className={styles.list}>
              {parsed.items.map((item, idx) => (
                <li key={idx}>{renderInline(item, `pre-${idx}`)}</li>
              ))}
            </ul>
          </div>
        </details>
      );
    }
    if (parsed.variant === "chips") {
      return (
        <ul className={styles.chipRow}>
          {parsed.items.map((item, idx) => (
            <li key={idx} className={styles.chip}>
              {renderInline(item, `chip-${idx}`)}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ul className={styles.list}>
        {parsed.items.map((item, idx) => (
          <li key={idx}>{renderInline(item, `li-${idx}`)}</li>
        ))}
      </ul>
    );
  }

  if (parsed.kind === "explanation") {
    const hasMetaDisclosure =
      parsed.learningObjectives.length > 0 || parsed.prerequisites.length > 0;

    return (
      <div className={styles.stack} data-testid="structured-lesson-content">
        {parsed.intuition && (
          <div className={styles.intuitionCard}>
            <p className={styles.sectionHeading}>Intuition</p>
            <MarkdownProse markdown={parsed.intuition} />
          </div>
        )}

        {parsed.technicalExplanation && (
          <section aria-label="Core Explanation">
            <MarkdownProse markdown={parsed.technicalExplanation} />
          </section>
        )}

        {parsed.coreConcepts.length > 0 && (
          <section aria-label="Key Concepts">
            <p className={styles.sectionHeading}>Key Concepts</p>
            <ul className={styles.chipRow}>
              {parsed.coreConcepts.map((concept, idx) => (
                <li key={idx} className={styles.chip}>
                  {renderInline(concept, `concept-${idx}`)}
                </li>
              ))}
            </ul>
          </section>
        )}

        {parsed.diagramMermaid && (
          <MermaidDiagram
            title={title ? `${title} — Diagram` : "Concept Diagram"}
            code={parsed.diagramMermaid}
          />
        )}

        {parsed.workedExamples.length > 0 && (
          <section aria-label="Worked Examples" className={styles.stack}>
            <p className={styles.sectionHeading} style={{ marginBottom: 0 }}>
              Worked Examples
            </p>
            {parsed.workedExamples.map((ex, idx) => (
              <WorkedExampleCard key={idx} example={ex} index={idx} />
            ))}
          </section>
        )}

        {parsed.commonMistakes.length > 0 && (
          <section
            aria-label="Common Pitfalls"
            className={`${styles.card} ${styles.cardWarn}`}
          >
            <p className={styles.sectionHeading} style={{ marginBottom: 0 }}>
              Common Pitfalls
            </p>
            <ul className={styles.list}>
              {parsed.commonMistakes.map((mistake, idx) => (
                <li key={idx}>{renderInline(mistake, `mistake-${idx}`)}</li>
              ))}
            </ul>
          </section>
        )}

        {parsed.examPerspective && (
          <section aria-label="Exam Perspective" className={styles.card}>
            <p className={styles.sectionHeading} style={{ marginBottom: 0 }}>
              Exam Perspective
            </p>
            <MarkdownProse markdown={parsed.examPerspective} />
          </section>
        )}

        {parsed.keyTakeaways.length > 0 && (
          <section
            aria-label="Key Takeaways"
            className={`${styles.card} ${styles.cardAccent}`}
          >
            <p className={styles.sectionHeading} style={{ marginBottom: 0 }}>
              Key Takeaways
            </p>
            <ul className={styles.list}>
              {parsed.keyTakeaways.map((takeaway, idx) => (
                <li key={idx}>{renderInline(takeaway, `takeaway-${idx}`)}</li>
              ))}
            </ul>
          </section>
        )}

        {parsed.extras.map((extra, idx) => (
          <section key={idx} className={styles.card}>
            <p className={styles.sectionHeading} style={{ marginBottom: 0 }}>
              {extra.heading}
            </p>
            {extra.text && <MarkdownProse markdown={extra.text} />}
            {extra.items && extra.items.length > 0 && (
              <ul className={styles.list}>
                {extra.items.map((item, iIdx) => (
                  <li key={iIdx}>
                    {renderInline(item, `extra-${idx}-${iIdx}`)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {hasMetaDisclosure && (
          <details className={styles.disclosure}>
            <summary className={styles.disclosureSummary}>
              <span>Objectives &amp; Prerequisites</span>
              <span className={styles.disclosureMeta}>
                {parsed.learningObjectives.length + parsed.prerequisites.length}{" "}
                items
              </span>
            </summary>
            <div className={styles.disclosureBody}>
              {parsed.learningObjectives.length > 0 && (
                <div>
                  <p className={styles.subSectionLabel}>Learning Objectives</p>
                  <ul className={styles.list}>
                    {parsed.learningObjectives.map((obj, idx) => (
                      <li key={idx}>{renderInline(obj, `obj-${idx}`)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {parsed.prerequisites.length > 0 && (
                <div>
                  <p className={styles.subSectionLabel}>Prerequisites</p>
                  <ul className={styles.list}>
                    {parsed.prerequisites.map((pre, idx) => (
                      <li key={idx}>{renderInline(pre, `pre-${idx}`)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        )}
      </div>
    );
  }

  return <MarkdownProse markdown={parsed.markdown} />;
}
