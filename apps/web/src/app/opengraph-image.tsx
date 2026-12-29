import { ImageResponse } from "next/og";

export const alt = "PRAXIS — Interactive B.Tech CSE Learning Workbench";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CELLS = [-1, 0, 3, 5, 9, 12];

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: "#0a0c10",
        color: "#f2f4f8",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 24,
          fontWeight: 600,
          letterSpacing: "0.08em",
          color: "#9aa3b2",
        }}
      >
        PRAXIS
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            fontSize: 64,
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
            maxWidth: 880,
          }}
        >
          Stop memorizing code. Watch it run
        </div>
        <div style={{ fontSize: 26, color: "#9aa3b2" }}>
          19 interactive visualizers · Python, C &amp; Java memory tracing
        </div>
      </div>

      <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
        {CELLS.map((val, idx) => {
          const isMid = idx === 4;
          return (
            <div
              key={val}
              style={{
                width: 96,
                height: 96,
                borderRadius: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 34,
                fontWeight: 600,
                background: isMid ? "#147bff" : "#151922",
                color: isMid ? "#ffffff" : idx < 3 ? "#4b5563" : "#f2f4f8",
                border: isMid
                  ? "2px solid #409cff"
                  : "1px solid rgba(154,163,178,0.16)",
              }}
            >
              {val}
            </div>
          );
        })}
      </div>
    </div>,
    { ...size },
  );
}
