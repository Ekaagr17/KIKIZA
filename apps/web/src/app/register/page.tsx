import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchCurrentSession } from "@/lib/api";
import { safeNextPath } from "@/lib/auth-redirect";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create account",
  robots: { index: false, follow: false },
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target = safeNextPath(next, "/progress");

  let isAuthenticated = false;
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) {
    try {
      await fetchCurrentSession({ cookieHeader });
      isAuthenticated = true;
    } catch {
      isAuthenticated = false;
    }
  }
  if (isAuthenticated) {
    redirect(target);
  }

  return (
    <div className="page-shell">
      <SiteHeader active="auth" />
      <main id="main-content" className="main-content auth-main">
        <AuthForm mode="register" nextPath={next} />
      </main>
    </div>
  );
}
