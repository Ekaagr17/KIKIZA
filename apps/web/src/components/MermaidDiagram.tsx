"use client";

import DOMPurify from "dompurify";
import { useEffect, useId, useMemo, useState } from "react";
import {
  stripUnsafeSvgConstructs,
  validateMermaidSource,
} from "@/lib/mermaid-safety";

let mermaidInitialized = false;

export function MermaidDiagram({
  code,
  title = "Concept diagram",
}: {
  code: string;
  title?: string;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const validation = useMemo(() => validateMermaidSource(code), [code]);
  const [svgState, setSvgState] = useState<{
    code: string;
    svg: string | null;
    error: string | null;
  }>({ code: "", svg: null, error: null });
  const [zoom, setZoom] = useState<number>(100);

  useEffect(() => {
    if (!validation.ok) return;

    let cancelled = false;
    (async () => {
      try {
        const mermaidModule = await import("mermaid");
        const mermaid = mermaidModule.default;
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            suppressErrorRendering: true,
            theme: "base",
            themeVariables: {
              darkMode: true,
              background: "#090a10",
              primaryColor: "#151722",
              primaryTextColor: "#f7f8fc",
              primaryBorderColor: "#ff1e42",
              secondaryColor: "#1e2130",
              secondaryTextColor: "#f7f8fc",
              secondaryBorderColor: "#00e5ff",
              tertiaryColor: "#090a10",
              tertiaryTextColor: "#b4b9d0",
              tertiaryBorderColor: "#26283a",
              lineColor: "#00e5ff",
              textColor: "#f7f8fc",
              mainBkg: "#151722",
              nodeBorder: "#ff1e42",
              clusterBkg: "#0c0d14",
              clusterBorder: "#00e5ff",
              edgeLabelBackground: "#090a10",
              fontFamily: "IBM Plex Sans, ui-sans-serif, sans-serif",
            },
          });
          mermaidInitialized = true;
        }
        const renderId = `kikiza-mmd-${reactId}-${Date.now()}`;
        const { svg } = await mermaid.render(renderId, code.trim());
        const purified = DOMPurify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: [
            "script",
            "foreignObject",
            "iframe",
            "object",
            "embed",
            "style",
          ],
          FORBID_ATTR: [
            "onclick",
            "onerror",
            "onload",
            "onmouseover",
            "onfocus",
            "xlink:href",
            "href",
          ],
        });
        const hardened = stripUnsafeSvgConstructs(purified);
        if (!cancelled) {
          setSvgState({ code, svg: hardened, error: null });
        }
      } catch {
        if (!cancelled) {
          setSvgState({
            code,
            svg: null,
            error: "Diagram could not be rendered. Showing source below.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, reactId, validation.ok]);

  const svgHtml = validation.ok && svgState.code === code ? svgState.svg : null;
  const renderError = !validation.ok
    ? (validation.reason ?? "Unsupported Mermaid diagram.")
    : svgState.code === code
      ? svgState.error
      : null;

  return (
    <figure
      className="panel-card"
      style={{
        padding: "1rem",
        margin: "0.75rem 0",
        display: "grid",
        gap: "0.75rem",
      }}
      data-testid="mermaid-diagram"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "0.5rem",
          flexWrap: "wrap",
        }}
      >
        <figcaption
          style={{
            margin: 0,
            fontSize: "0.875rem",
            fontWeight: 500,
            color: "var(--text-secondary)",
          }}
        >
          {title}
        </figcaption>
        {svgHtml && (
          <div
            role="group"
            aria-label="Diagram zoom controls"
            style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}
          >
            <button
              type="button"
              className="btn-secondary"
              aria-label="Zoom out diagram"
              onClick={() => setZoom((z) => Math.max(60, z - 20))}
            >
              −
            </button>
            <span
              className="mono muted-note"
              style={{ minWidth: "3.2rem", textAlign: "center" }}
            >
              {zoom}%
            </span>
            <button
              type="button"
              className="btn-secondary"
              aria-label="Zoom in diagram"
              onClick={() => setZoom((z) => Math.min(200, z + 20))}
            >
              +
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setZoom(100)}
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {svgHtml ? (
        <div
          role="img"
          aria-label={title}
          style={{
            overflowX: "auto",
            background: "rgba(0,0,0,0.22)",
            borderRadius: "6px",
            padding: "0.75rem",
          }}
        >
          <div
            style={{
              width: `${zoom}%`,
              minWidth: "fit-content",
              transformOrigin: "top left",
            }}
            dangerouslySetInnerHTML={{ __html: svgHtml }}
          />
        </div>
      ) : renderError ? (
        <div role="note" className="muted-note" style={{ padding: "0.5rem 0" }}>
          <strong>Fallback view:</strong> {renderError}
        </div>
      ) : (
        <p className="muted-note" aria-busy="true">
          Rendering diagram…
        </p>
      )}

      <details open={Boolean(renderError)}>
        <summary className="muted-note" style={{ cursor: "pointer" }}>
          View Mermaid diagram source
        </summary>
        <pre
          className="mono"
          style={{
            overflowX: "auto",
            background: "rgba(0,0,0,0.3)",
            padding: "0.75rem",
            borderRadius: "6px",
            fontSize: "0.82rem",
            marginTop: "0.5rem",
          }}
        >
          <code>{code}</code>
        </pre>
      </details>
    </figure>
  );
}
