import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000"),
  ),
  title: {
    default: "PRAXIS — Interactive B.Tech CSE Learning",
    template: "%s — PRAXIS",
  },
  description:
    "Step through live pointers, memory frames, trees, DP tables, and algorithms across B.Tech CSE.",
  openGraph: {
    title: "PRAXIS — Stop memorizing code. Watch it run",
    description:
      "Interactive B.Tech CSE workbench with 19 step-by-step visualizers and isolated Python, C, and Java tracing.",
    type: "website",
    siteName: "PRAXIS",
  },
  twitter: {
    card: "summary_large_image",
    title: "PRAXIS — Stop memorizing code. Watch it run",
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
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
