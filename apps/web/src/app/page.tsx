import type { Metadata } from "next";
import Link from "next/link";
import { ApiOfflineBanner } from "@/components/ApiOfflineBanner";
import {
  CpuPipelineFigure,
  CuratedHairline,
  MemoryBridgeFigure,
  TreeMergeFigure,
} from "@/components/hairline/KikizaHairlineFigures";
import { JsonLd } from "@/components/JsonLd";
import { KineticHero } from "@/components/KineticHero";
import {
  ComicIndexTag,
  ElementalTypePill,
  PokedexScreenBezel,
  PokeSplitDivider,
  type ElementalDomain,
} from "@/components/pokedex/PokedexPrimitives";
import { SiteHeader } from "@/components/SiteHeader";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  SITE_NAME,
  SITE_URL,
} from "@/lib/seo";
import styles from "./HomePage.module.css";

export const metadata: Metadata = {
  title: { absolute: DEFAULT_TITLE },
  description: DEFAULT_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_URL}/`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
};

const HOME_SCHEMA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "en",
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      description: DEFAULT_DESCRIPTION,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      featureList: [
        "Interactive algorithm and graph visualizers",
        "Physics derivations and Mermaid architecture diagrams",
        "Browser-based C, Python, and Java memory tracing (KIKIZA LIVE)",
        "Semester 1 to 8 B.Tech CS practice and Mistake Bank",
      ],
    },
  ],
};

const DECK_MODULES: ReadonlyArray<{
  index: number;
  tone: "volt" | "crimson" | "cyan";
  domain: ElementalDomain;
  title: string;
  caption: string;
  href: string;
  visual: "pipeline" | "tree" | "settle" | "memory";
}> = [
  {
    index: 1,
    tone: "crimson",
    domain: "SYS",
    title: "Structured notes",
    caption: "KaTeX derivations and themed Mermaid diagrams",
    href: "/learn",
    visual: "pipeline",
  },
  {
    index: 2,
    tone: "volt",
    domain: "ALGO",
    title: "Interactive visualizers",
    caption: "Live editable inputs above every stage",
    href: "/visualize",
    visual: "tree",
  },
  {
    index: 3,
    tone: "cyan",
    domain: "DATA",
    title: "Focused practice",
    caption: "Difficulty drills with an automatic Mistake Bank",
    href: "/practice",
    visual: "settle",
  },
  {
    index: 4,
    tone: "crimson",
    domain: "CODE",
    title: "KIKIZA LIVE",
    caption: "Stack frames and heap links in an isolated sandbox",
    href: "/visualize",
    visual: "memory",
  },
];

const DOMAIN_DECK: ReadonlyArray<{
  domain: ElementalDomain;
  title: string;
  sub: string;
  href: string;
  kind: "branches" | "cabinet" | "router" | "plot";
}> = [
  {
    domain: "ALGO",
    title: "Algorithms",
    sub: "Sorting, Dijkstra, DP",
    href: "/visualize",
    kind: "branches",
  },
  {
    domain: "SYS",
    title: "OS & Arch",
    sub: "Scheduling, deadlocks, cache",
    href: "/visualize",
    kind: "cabinet",
  },
  {
    domain: "NET",
    title: "Networks",
    sub: "Packets, TLS, ciphers",
    href: "/visualize",
    kind: "router",
  },
  {
    domain: "AI/ML",
    title: "AI & Math",
    sub: "Gradients, plots, DBMS",
    href: "/visualize",
    kind: "plot",
  },
];

export default function HomePage() {
  return (
    <div className="page-shell">
      <JsonLd data={HOME_SCHEMA} />
      <SiteHeader active="overview" />

      <main id="main-content" className={styles.main}>
        <ApiOfflineBanner />

        <KineticHero />

        <PokeSplitDivider />

        <section className={styles.deckSection} aria-labelledby="deck-heading">
          <div className={styles.sectionBar}>
            <h2 id="deck-heading" className={styles.sectionHeading}>
              Study deck
            </h2>
            <ElementalTypePill type="CODE" label="SEM 1–8" />
          </div>

          <div className={styles.comicGrid}>
            {DECK_MODULES.map((mod) => (
              <Link
                key={mod.index}
                href={mod.href}
                className={
                  mod.index === 1 || mod.index === 4
                    ? `${styles.comicPanel} ${styles.comicPanelWide}`
                    : styles.comicPanel
                }
              >
                <div className={styles.panelHead}>
                  <div className={styles.panelHeadLeft}>
                    <ComicIndexTag value={mod.index} tone={mod.tone} />
                    <h3 className={styles.panelTitle}>{mod.title}</h3>
                  </div>
                  <ElementalTypePill type={mod.domain} />
                </div>

                <div className={styles.panelBody}>
                  <PokedexScreenBezel className={styles.panelScreen}>
                    {mod.visual === "pipeline" && (
                      <CpuPipelineFigure plate="sunken" />
                    )}
                    {mod.visual === "tree" && (
                      <TreeMergeFigure plate="sunken" />
                    )}
                    {mod.visual === "settle" && (
                      <CuratedHairline
                        kind="settle"
                        plate="sunken"
                        label="Adaptive practice schematic"
                      />
                    )}
                    {mod.visual === "memory" && (
                      <MemoryBridgeFigure plate="sunken" />
                    )}
                  </PokedexScreenBezel>

                  <div className={styles.panelFoot}>
                    <span className={styles.panelCaption}>{mod.caption}</span>
                    <span className={styles.panelArrow} aria-hidden="true">
                      →
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <PokeSplitDivider />

        <section
          className={styles.domainSection}
          aria-labelledby="domains-heading"
        >
          <div className={styles.sectionBar}>
            <h2 id="domains-heading" className={styles.sectionHeading}>
              Visualizer domains
            </h2>
            <Link href="/visualize" className={styles.sectionAction}>
              Open studio →
            </Link>
          </div>

          <div className={styles.domainGrid}>
            {DOMAIN_DECK.map((d) => (
              <Link key={d.title} href={d.href} className={styles.domainCard}>
                <div className={styles.domainCardHead}>
                  <ElementalTypePill type={d.domain} />
                </div>
                <PokedexScreenBezel className={styles.domainScreen}>
                  <CuratedHairline
                    kind={d.kind}
                    plate="sunken"
                    label={d.title}
                  />
                </PokedexScreenBezel>
                <div className={styles.domainCardMeta}>
                  <h3 className={styles.domainTitle}>{d.title}</h3>
                  <p className={styles.domainSub}>{d.sub}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span className={styles.footerBrand}>Kikiza</span>
          <div className={styles.footerLinks}>
            <Link href="/learn" className={styles.footerLink}>
              Curriculum
            </Link>
            <Link href="/visualize" className={styles.footerLink}>
              Visualizer
            </Link>
            <Link href="/practice" className={styles.footerLink}>
              Practice
            </Link>
            <Link href="/assessments" className={styles.footerLink}>
              Assessments
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
