"use client";

import { useEffect, useState } from "react";
import { fetchApiHealth } from "@/lib/api";

/**
 * Silent health probe: renders nothing when healthy or loading.
 * Shows a single calm inline alert strictly when the API is unreachable.
 */
export function ApiOfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchApiHealth(controller.signal)
      .then(() => setOffline(false))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setOffline(true);
      });
    return () => controller.abort();
  }, []);

  if (!offline) return null;

  return (
    <div className="api-offline-banner" role="alert">
      API unreachable — start the backend to load live lessons and saved
      progress.
    </div>
  );
}
