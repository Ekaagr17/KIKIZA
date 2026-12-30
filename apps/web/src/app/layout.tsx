import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Space_Grotesk } from "next/font/google";
import "@astryxdesign/core/astryx.css";
import "katex/dist/katex.min.css";
import { AstryxThemeProvider } from "@/components/AstryxThemeProvider";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display-sans",
  display: "swap",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0c0d14",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000"),
  ),
  title: {
    default: "KIKIZA — Spider-Dex CS Deck",
    template: "%s — KIKIZA",
  },
  description:
    "Interactive CS engineering deck with live visualizers, diagrams, and memory tracing.",
  openGraph: {
    title: "KIKIZA — Watch pointers, trees, and physics click",
    description:
      "Interactive CS engineering deck with live visualizers, diagrams, and memory tracing.",
    type: "website",
    siteName: "KIKIZA",
  },
  twitter: {
    card: "summary_large_image",
    title: "KIKIZA — Watch pointers, trees, and physics click",
    description:
      "Interactive CS engineering deck with live visualizers, diagrams, and memory tracing.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${spaceGrotesk.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
      data-theme="dark"
    >
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AstryxThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </AstryxThemeProvider>
      </body>
    </html>
  );
}
