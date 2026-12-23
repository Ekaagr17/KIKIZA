/**
 * Strictly validate post-auth redirect targets to block open-redirect attacks.
 * Allows only same-origin relative paths beginning with a single "/".
 */
export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/progress",
): string {
  if (!raw) return fallback;
  const candidate = raw.trim();
  if (candidate.length === 0 || candidate.length > 512) return fallback;
  if (!candidate.startsWith("/")) return fallback;
  if (candidate.startsWith("//") || candidate.startsWith("/\\"))
    return fallback;
  if (/[\r\n\t\0]/.test(candidate)) return fallback;
  if (candidate.includes("://")) return fallback;
  return candidate;
}
