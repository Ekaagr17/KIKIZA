import type { Metadata } from "next";
import { AcademicReviewQueuePanel } from "@/components/admin/AcademicReviewQueuePanel";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Console | PRAXIS",
  description:
    "RBAC-protected operational oversight, curriculum review audit log, content management, worker safety gates, and user management.",
};

export default function AdminPage() {
  return (
    <div className="page-shell">
      <SiteHeader active="admin" />
      <main id="main-content" className="main-content main-wide">
        <AdminConsole />
        <AcademicReviewQueuePanel />
      </main>
    </div>
  );
}
