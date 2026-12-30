"use client";

import { Theme } from "@astryxdesign/core/theme";
import { kikizaBenchTheme } from "@/lib/astryx-theme";

export function AstryxThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Theme theme={kikizaBenchTheme} mode="dark">
      {children}
    </Theme>
  );
}
