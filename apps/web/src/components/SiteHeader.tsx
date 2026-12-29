"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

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
            href="/learn"
            className={active === "learn" ? "nav-link nav-active" : "nav-link"}
          >
            Curriculum
          </Link>
          <Link
            href="/visualize"
            className={
              active === "visualize" ? "nav-link nav-active" : "nav-link"
            }
          >
            Visualizer
          </Link>
          <Link
            href="/practice"
            className={
              active === "practice" ? "nav-link nav-active" : "nav-link"
            }
          >
            Practice
          </Link>
          <Link
            href="/assessments"
            className={
              active === "assessments" ? "nav-link nav-active" : "nav-link"
            }
          >
            Assessments
          </Link>
          {!isLoading && user ? (
            <>
              <Link
                href="/dashboard"
                className={
                  active === "dashboard" ? "nav-link nav-active" : "nav-link"
                }
              >
                Dashboard
              </Link>
              <Link
                href="/revision"
                className={
                  active === "revision" ? "nav-link nav-active" : "nav-link"
                }
              >
                Revision
              </Link>
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className={
                    active === "admin" ? "nav-link nav-active" : "nav-link"
                  }
                >
                  Admin
                </Link>
              )}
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
                Get started
              </Link>
            </>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
