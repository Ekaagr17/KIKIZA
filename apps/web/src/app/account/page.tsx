import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/AccountPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchCurrentSession } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) {
    redirect("/login?next=/account");
  }

  let session;
  try {
    session = await fetchCurrentSession({ cookieHeader });
  } catch {
    redirect("/login?next=/account");
  }

  return (
    <div className="page-shell">
      <SiteHeader active="account" />
      <main id="main-content" className="main-content">
        <AccountPanel initialUser={session.user} />
      </main>
    </div>
  );
}
