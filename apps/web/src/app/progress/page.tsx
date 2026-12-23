import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ProgressDashboard } from "@/components/ProgressDashboard";
import { SiteHeader } from "@/components/SiteHeader";
import {
  fetchCurrentSession,
  fetchMyAttempts,
  fetchProgressSummary,
} from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) {
    redirect("/login?next=/progress");
  }

  let session;
  let summary;
  let attempts;
  try {
    [session, summary, attempts] = await Promise.all([
      fetchCurrentSession({ cookieHeader }),
      fetchProgressSummary({ cookieHeader }),
      fetchMyAttempts({ cookieHeader, limit: 20, offset: 0 }),
    ]);
  } catch {
    redirect("/login?next=/progress");
  }

  return (
    <div className="page-shell">
      <SiteHeader active="progress" />
      <main id="main-content" className="main-content">
        <ProgressDashboard
          user={session.user}
          summary={summary}
          attempts={attempts}
        />
      </main>
    </div>
  );
}
