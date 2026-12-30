"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "@astryxdesign/core/Drawer";
import { useAuth } from "@/components/AuthProvider";
import { PokedexLensStrip } from "@/components/pokedex/PokedexPrimitives";
import styles from "./SiteHeader.module.css";

interface SiteHeaderProps {
  active?:
    | "overview"
    | "dashboard"
    | "learn"
    | "visualize"
    | "practice"
    | "assessments"
    | "revision"
    | "progress"
    | "admin"
    | "account"
    | "auth";
}

const PRIMARY_LINKS = [
  { href: "/learn", label: "Curriculum", key: "learn" },
  { href: "/visualize", label: "Visualizer", key: "visualize" },
  { href: "/practice", label: "Practice", key: "practice" },
  { href: "/assessments", label: "Assessments", key: "assessments" },
] as const;

function KikizaGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={styles.brandMark}
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="21"
        height="21"
        rx="5"
        fill="var(--surface-sunken)"
        stroke="var(--border-ink)"
        strokeWidth="2"
      />
      <path
        d="M8.25 6.5V17.5"
        stroke="var(--text-primary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M15.5 7.25L9.75 12L15.5 16.75"
        stroke="var(--text-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16.5" cy="12" r="2.2" fill="var(--accent)" />
      <circle
        cx="16.5"
        cy="12"
        r="3.2"
        stroke="var(--accent-secondary)"
        strokeWidth="1"
      />
    </svg>
  );
}

export function SiteHeader({ active }: SiteHeaderProps) {
  const router = useRouter();
  const { user, isLoading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brandCluster}>
          <Link href="/" className={styles.brand}>
            <KikizaGlyph />
            <span className={styles.wordmark}>Kikiza</span>
          </Link>
          <span className={styles.lensWrap}>
            <PokedexLensStrip size="sm" />
          </span>
        </div>

        <nav className={styles.desktopNav} aria-label="Primary">
          {PRIMARY_LINKS.map((item) => {
            const isActive = active === item.key;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  isActive
                    ? `${styles.navLink} ${styles.navActive}`
                    : styles.navLink
                }
              >
                {item.label}
              </Link>
            );
          })}

          {!isLoading && user ? (
            <>
              <span className={styles.divider} aria-hidden="true" />
              <Link
                href="/dashboard"
                className={
                  active === "dashboard"
                    ? `${styles.navLink} ${styles.navActive}`
                    : styles.navLink
                }
              >
                Dashboard
              </Link>
              <Link
                href="/revision"
                className={
                  active === "revision"
                    ? `${styles.navLink} ${styles.navActive}`
                    : styles.navLink
                }
              >
                Revision
              </Link>
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className={
                    active === "admin"
                      ? `${styles.navLink} ${styles.navActive}`
                      : styles.navLink
                  }
                >
                  Admin
                </Link>
              )}
              <Link
                href="/account"
                className={
                  active === "account"
                    ? `${styles.navLink} ${styles.navActive}`
                    : styles.navLink
                }
              >
                Account
              </Link>
              <button
                type="button"
                className={styles.signOutBtn}
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </>
          ) : !isLoading ? (
            <>
              <span className={styles.divider} aria-hidden="true" />
              <Link
                href="/login"
                className={
                  active === "auth"
                    ? `${styles.navLink} ${styles.navActive}`
                    : styles.navLink
                }
              >
                Sign in
              </Link>
              <Link href="/register" className={styles.ctaBtn}>
                Get started
              </Link>
            </>
          ) : null}
        </nav>

        <button
          type="button"
          className={styles.menuBtn}
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2.5 5H15.5M2.5 9H15.5M2.5 13H15.5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <Drawer
        isOpen={menuOpen}
        onOpenChange={setMenuOpen}
        side="end"
        width={300}
        label="Navigation menu"
      >
        <div className={styles.drawerHead}>
          <div className={styles.brandCluster}>
            <span className={styles.wordmark}>Kikiza</span>
            <PokedexLensStrip size="sm" />
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            aria-label="Close navigation menu"
            onClick={() => setMenuOpen(false)}
          >
            ×
          </button>
        </div>

        <nav className={styles.drawerBody} aria-label="Mobile navigation">
          {PRIMARY_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className={
                active === item.key
                  ? `${styles.drawerLink} ${styles.drawerLinkActive}`
                  : styles.drawerLink
              }
            >
              {item.label}
            </Link>
          ))}

          <div className={styles.drawerActions}>
            {!isLoading && user ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className={
                    active === "dashboard"
                      ? `${styles.drawerLink} ${styles.drawerLinkActive}`
                      : styles.drawerLink
                  }
                >
                  Dashboard
                </Link>
                <Link
                  href="/revision"
                  onClick={() => setMenuOpen(false)}
                  className={
                    active === "revision"
                      ? `${styles.drawerLink} ${styles.drawerLinkActive}`
                      : styles.drawerLink
                  }
                >
                  Revision
                </Link>
                {user.role === "admin" && (
                  <Link
                    href="/admin"
                    onClick={() => setMenuOpen(false)}
                    className={styles.drawerLink}
                  >
                    Admin
                  </Link>
                )}
                <Link
                  href="/account"
                  onClick={() => setMenuOpen(false)}
                  className={styles.drawerLink}
                >
                  Account
                </Link>
                <button
                  type="button"
                  className={styles.signOutBtn}
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </>
            ) : !isLoading ? (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className={styles.drawerLink}
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMenuOpen(false)}
                  className={styles.ctaBtn}
                >
                  Get started
                </Link>
              </>
            ) : null}
          </div>
        </nav>
      </Drawer>
    </header>
  );
}
