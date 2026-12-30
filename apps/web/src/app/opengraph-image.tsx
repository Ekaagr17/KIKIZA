import { ImageResponse } from "next/og";

export const alt = "KIKIZA — Spider-Dex CS Engineering Deck";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TAGS = [
  { code: "ALGO", bg: "#ffe600", fg: "#090a10" },
  { code: "SYS", bg: "#ff1e42", fg: "#ffffff" },
  { code: "NET", bg: "#00e5ff", fg: "#090a10" },
  { code: "AI/ML", bg: "#ff2a85", fg: "#ffffff" },
  { code: "MATH", bg: "#00e676", fg: "#090a10" },
];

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
        background: "#0c0d14",
        color: "#f7f8fc",
        border: "6px solid #26283a",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          fontSize: 28,
          fontWeight: 700,
          letterSpacing: "-0.02em",
          color: "#f7f8fc",
        }}
      >
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: 999,
            background: "#00e5ff",
            border: "3px solid #f7f8fc",
          }}
        />
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: "#ff1e42",
          }}
        />
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: "#ffe600",
          }}
        />
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: "#00e676",
          }}
        />
        <span>KIKIZA</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
            maxWidth: 960,
            display: "flex",
            flexWrap: "wrap",
            gap: "0 18px",
          }}
        >
          <span>Watch</span>
          <span
            style={{
              color: "#ffe600",
              borderBottom: "6px solid #ff1e42",
              textShadow: "-3px 0 0 #ff1e42, 3px 0 0 #00e5ff",
            }}
          >
            Pointers
          </span>
          <span>actually make sense.</span>
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {TAGS.map((t) => (
          <div
            key={t.code}
            style={{
              padding: "8px 18px",
              fontSize: 20,
              fontWeight: 800,
              background: t.bg,
              color: t.fg,
              border: "3px solid #000000",
              boxShadow: "4px 4px 0 #000000",
            }}
          >
            {t.code}
          </div>
        ))}
      </div>
    </div>,
    { ...size },
  );
}
