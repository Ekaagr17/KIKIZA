import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRAXIS — Interactive B.Tech CSE Learning",
  description:
    "Curriculum-aware interactive computer science learning platform with visualizations, practice checks, and saved student progress.",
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
