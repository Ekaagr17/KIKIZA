import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Plus_Jakarta_Sans,
  Space_Grotesk,
} from "next/font/google";
import "katex/dist/katex.min.css";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display-sans",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000"),
  ),
  title: {
    default: "KIKIZA — Interactive B.Tech CSE Studio",
    template: "%s — KIKIZA",
  },
  description:
    "Step through live pointers, memory frames, trees, DP tables, and algorithms across B.Tech CSE.",
  openGraph: {
    title: "KIKIZA — Stop memorizing code. Watch it run",
    description:
      "Interactive B.Tech CSE workbench with 19 step-by-step visualizers and isolated Python, C, and Java tracing.",
    type: "website",
    siteName: "KIKIZA",
  },
  twitter: {
    card: "summary_large_image",
    title: "KIKIZA — Stop memorizing code. Watch it run",
    description:
      "Interactive B.Tech CSE workbench with 19 step-by-step visualizers and isolated Python, C, and Java tracing.",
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
      className={`${spaceGrotesk.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
