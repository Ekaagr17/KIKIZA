import { defineTheme } from "@astryxdesign/core/theme";

/**
 * KIKIZA — True Spider-Verse × Pokédex Hardware theme for @astryxdesign/core.
 */
export const kikizaBenchTheme = defineTheme({
  name: "kikiza-spider-pokedex",
  tokens: {
    "--color-accent": ["#e6193b", "#ff1e42"],
    "--color-accent-muted": [
      "rgba(230, 25, 59, 0.14)",
      "rgba(255, 30, 66, 0.18)",
    ],
    "--color-on-accent": ["#ffffff", "#ffffff"],
    "--color-neutral": [
      "rgba(12, 13, 20, 0.1)",
      "rgba(247, 248, 252, 0.08)",
    ],
    "--color-background-body": ["#f7f8fc", "#0c0d14"],
    "--color-background-surface": ["#ffffff", "#151722"],
    "--color-background-card": ["#ffffff", "#151722"],
    "--color-background-popover": ["#ffffff", "#1e2130"],
    "--color-background-muted": [
      "rgba(12, 13, 20, 0.06)",
      "rgba(247, 248, 252, 0.06)",
    ],
    "--color-background-inverted": ["#0c0d14", "#f7f8fc"],
    "--color-overlay": ["rgba(9, 10, 16, 0.55)", "rgba(9, 10, 16, 0.82)"],
    "--color-overlay-hover": [
      "rgba(12, 13, 20, 0.06)",
      "rgba(247, 248, 252, 0.06)",
    ],
    "--color-overlay-pressed": [
      "rgba(12, 13, 20, 0.1)",
      "rgba(247, 248, 252, 0.12)",
    ],
    "--color-text-primary": ["#0c0d14", "#f7f8fc"],
    "--color-text-secondary": ["#454a66", "#b4b9d0"],
    "--color-text-disabled": ["#6e7491", "#848aa6"],
    "--color-text-accent": ["#c91030", "#ff4765"],
    "--color-icon-primary": ["#0c0d14", "#f7f8fc"],
    "--color-icon-secondary": ["#454a66", "#b4b9d0"],
    "--color-icon-accent": ["#c91030", "#ff4765"],
    "--color-icon-disabled": ["#6e7491", "#848aa6"],
    "--color-border": ["#d0d4e4", "#26283a"],
    "--color-border-emphasized": ["#9fa6c2", "#3a3e59"],
    "--color-border-control": ["#838ba8", "#454a66"],
    "--color-track": ["#d0d4e4", "#26283a"],
    "--color-skeleton": ["#e2e5f0", "#1e2130"],
    "--color-shadow": ["rgba(0, 0, 0, 0.18)", "rgba(0, 0, 0, 0.72)"],
    "--color-success": ["#00b35c", "#00e676"],
    "--color-success-muted": [
      "rgba(0, 179, 92, 0.14)",
      "rgba(0, 230, 118, 0.16)",
    ],
    "--color-on-success": ["#090a10", "#090a10"],
    "--color-warning": ["#e6cf00", "#ffe600"],
    "--color-warning-muted": [
      "rgba(230, 207, 0, 0.16)",
      "rgba(255, 230, 0, 0.18)",
    ],
    "--color-on-warning": ["#090a10", "#090a10"],
    "--color-error": ["#e01f74", "#ff2a85"],
    "--color-error-muted": [
      "rgba(224, 31, 116, 0.14)",
      "rgba(255, 42, 133, 0.16)",
    ],
    "--color-on-error": ["#ffffff", "#ffffff"],
    "--color-info": ["#00b8cc", "#00e5ff"],
    "--color-info-muted": [
      "rgba(0, 184, 204, 0.14)",
      "rgba(0, 229, 255, 0.16)",
    ],
    "--color-on-info": ["#090a10", "#090a10"],
    "--radius-container": "10px",
    "--radius-element": "6px",
  },
});
