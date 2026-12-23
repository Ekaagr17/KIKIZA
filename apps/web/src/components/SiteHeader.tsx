"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

interface SiteHeaderProps {
  active?: "overview" | "learn" | "progress" | "account" | "auth";
}

export function SiteHeader({ active }: SiteHeaderProps) {
  const router = useRouter();
  const { user, isLoading, signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-mark">
          PRAXIS
        </Link>
        <nav className="site-nav" aria-label="Primary">
          <Link
            href="/"
            className={
              active === "overview" ? "nav-link nav-active" : "nav-link"
            }
          >
            Overview
          </Link>
          <Link
            href="/learn"
            className={active === "learn" ? "nav-link nav-active" : "nav-link"}
          >
            Semesters
          </Link>
          {!isLoading && user ? (
            <>
              <Link
                href="/progress"
                className={
                  active === "progress" ? "nav-link nav-active" : "nav-link"
                }
              >
                Progress
              </Link>
              <Link
                href="/account"
                className={
                  active === "account" ? "nav-link nav-active" : "nav-link"
                }
              >
                Account
              </Link>
              <button
                type="button"
                className="nav-button"
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </>
          ) : !isLoading ? (
            <>
              <Link
                href="/login"
                className={
                  active === "auth" ? "nav-link nav-active" : "nav-link"
                }
              >
                Sign in
              </Link>
              <Link href="/register" className="nav-pill">
                Create account
              </Link>
            </>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
