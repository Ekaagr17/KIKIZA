import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { TopicWorkspace } from "@/components/TopicWorkspace";
import { fetchTopicDetail } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function TopicPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let topic;
  try {
    topic = await fetchTopicDetail(slug);
  } catch {
    notFound();
  }

  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand-mark">
            PRAXIS
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <Link href="/" className="nav-link">
              Overview
            </Link>
            <Link href="/learn" className="nav-link nav-active">
              Semesters
            </Link>
          </nav>
        </div>
      </header>

      <DemoBanner />

      <main id="main-content" className="main-content main-wide">
        <TopicWorkspace topic={topic} />
      </main>
    </div>
  );
}
