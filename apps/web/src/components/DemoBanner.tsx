"use client";

import { useAuth } from "@/components/AuthProvider";

export function DemoBanner() {
  const { user, isLoading } = useAuth();

  return (
    <div
      className="demo-banner"
      role="note"
      aria-label="Demonstration mode notice"
    >
      <div className="demo-banner-inner">
        <span className="demo-tag">Local Demo</span>
        <p className="demo-banner-text">
          {!isLoading && user ? (
            <>
              Synthetic demonstration lesson content — not official UPES
              syllabus material. Your progress and practice attempts are saved
              to your account.
            </>
          ) : (
            <>
              Synthetic demonstration content — not official UPES syllabus
              material. Progress checked while signed out is stored in this
              browser only and stays separate from student accounts.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
