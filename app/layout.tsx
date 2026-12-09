import type { Metadata } from "next";
import Link from "next/link";
import { getMe, isStaff } from "@/lib/session";
import { signOut } from "./login/actions";
import "./globals.css";

export const metadata: Metadata = { title: "Wasatch Provisions Claims" };

const ROLE_NAMES = { dealer: "Dealer", rep: "Rep", lead: "Lead", am: "Account manager", finance: "Finance" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  return (
    <html lang="en">
      <body>
        <header className="top">
          <span className="brand">Wasatch Provisions · Claims</span>
          {me && me.role !== "finance" && <Link href="/">Claims</Link>}
          {me && me.role !== "finance" && <Link href="/claims/new">New claim</Link>}
          {me && isStaff(me.role) && <Link href="/approvals">Approvals</Link>}
          {me && (me.role === "finance" || me.role === "lead") && <Link href="/finance">Approved credits</Link>}
          {me && (
            <span className="who">
              {me.fullName} · {ROLE_NAMES[me.role]}{" "}
              <form action={signOut} style={{ display: "inline" }}>
                <button className="secondary" style={{ padding: "2px 10px", marginLeft: 8 }}>Sign out</button>
              </form>
            </span>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
