import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export const revalidate = 3600;

interface SitemapSemester {
  id: string;
  subject_count: number;
}

interface SitemapSubjectSummary {
  slug: string;
}

interface SitemapSubjectDetail {
  slug: string;
  units: Array<{
    unit_number: number;
    topics: Array<{
      slug: string;
      subtopics?: Array<{ slug: string }>;
    }>;
  }>;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 4000,
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/learn`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/visualize`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/practice`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/assessments`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/curriculum`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/revision`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  // Gracefully query public curriculum slugs with a strict timeout so builds
  // never hang or fail if the Render free backend is asleep.
  const apiBase = (
    process.env.KIKIZA_API_INTERNAL_URL?.trim() || "https://kikiza.onrender.com"
  ).replace(/\/$/, "");

  const semRes = await fetchJsonWithTimeout<{ items: SitemapSemester[] }>(
    `${apiBase}/api/v1/semesters`,
    3500,
  );
  if (!semRes?.items?.length) {
    return entries;
  }

  const seenUrls = new Set(entries.map((e) => e.url));
  const addUrl = (path: string, priority: number) => {
    const url = `${SITE_URL}${path}`;
    if (seenUrls.has(url)) return;
    seenUrls.add(url);
    entries.push({
      url,
      lastModified: now,
      changeFrequency: "weekly",
      priority,
    });
  };

  const subjectLists = await Promise.all(
    semRes.items
      .filter((s) => s.subject_count > 0)
      .map((s) =>
        fetchJsonWithTimeout<{ items: SitemapSubjectSummary[] }>(
          `${apiBase}/api/v1/semesters/${encodeURIComponent(s.id)}/subjects?limit=100&offset=0`,
          3500,
        ),
      ),
  );

  const subjectSlugs = new Set<string>();
  for (const list of subjectLists) {
    for (const subj of list?.items ?? []) {
      subjectSlugs.add(subj.slug);
    }
  }

  // Cap concurrent detail requests so cold backends stay responsive during build.
  const slugArray = [...subjectSlugs].slice(0, 60);
  const details = await Promise.all(
    slugArray.map((slug) =>
      fetchJsonWithTimeout<SitemapSubjectDetail>(
        `${apiBase}/api/v1/subjects/${encodeURIComponent(slug)}`,
        3500,
      ),
    ),
  );

  for (const detail of details) {
    if (!detail) continue;
    addUrl(`/learn/subjects/${detail.slug}`, 0.8);
    for (const unit of detail.units ?? []) {
      addUrl(`/learn/subjects/${detail.slug}/units/${unit.unit_number}`, 0.7);
      for (const topic of unit.topics ?? []) {
        addUrl(`/learn/topics/${topic.slug}`, 0.75);
        for (const sub of topic.subtopics ?? []) {
          addUrl(`/learn/topics/${sub.slug}`, 0.65);
        }
      }
    }
  }

  return entries;
}
