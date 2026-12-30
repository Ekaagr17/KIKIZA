export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://kikiza.vercel.app"
).replace(/\/$/, "");

export const SITE_NAME = "KIKIZA";

export const DEFAULT_OG_IMAGES = [
  {
    url: `${SITE_URL}/opengraph-image`,
    width: 1200,
    height: 630,
    alt: "KIKIZA: Spider-Dex CS Engineering Deck",
  },
];

export const DEFAULT_TITLE =
  "KIKIZA: Interactive CS Visualizers and Code Tracing";

export const DEFAULT_DESCRIPTION =
  "Study B.Tech CS with interactive algorithm visualizers, physics derivations, Mermaid diagrams, and browser-based C, Python, and Java memory tracing.";

/** Keep meta titles concise (<= 60 chars) for clean Google search display. */
export function clampTitle(raw: string, max = 58): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced}`.trim();
}

/** Keep meta descriptions concise (<= 158 chars) with clean word boundaries. */
export function clampDescription(raw: string, max = 156): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > 60 ? sliced.slice(0, lastSpace) : sliced}.`.trim();
}
