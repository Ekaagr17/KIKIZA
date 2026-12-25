import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { StudentDashboard } from "@/components/StudentDashboard";

export const metadata: Metadata = {
  title: "Dashboard — PRAXIS",
  description:
    "View your live XP, level progress, streaks, challenges, achievements, opt-in leaderboard, and topic progress.",
};

export default function DashboardPage() {
  return (
    <div className="page-shell">
      <SiteHeader active="dashboard" />
      <main id="main-content" className="main-content">
        <StudentDashboard />
      </main>
    </div>
  );
}
