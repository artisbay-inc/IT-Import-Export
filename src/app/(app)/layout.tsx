import Link from "next/link";
import { Brand } from "@/components/Brand";
import { NavLinks, TokyoClock } from "@/components/client";
import { signOut } from "@/app/actions/auth";
import { homeFor, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const s = await getSettings();
  const links: { href: string; label: string; count?: number }[] = [];
  if (user.role === "superadmin") {
    const pending = await prisma.bidRequest.count({ where: { status: "pending", company: { isHouse: true } } });
    links.push(
      { href: "/admin", label: "Overview" },
      { href: "/admin/companies", label: "Companies", count: pending },
      { href: "/admin/feed", label: "Auction data" },
      { href: "/admin/settings", label: "Settings" },
      { href: "/auctions", label: "Auctions" },
    );
  } else if (user.role === "dealer") {
    const pending = await prisma.bidRequest.count({ where: { status: "pending", companyId: user.companyId! } });
    links.push(
      { href: "/dealer", label: "Overview" },
      { href: "/dealer/bids", label: "Bid requests", count: pending },
      { href: "/dealer/members", label: "Members" },
      { href: "/auctions", label: "Auctions" },
      { href: "/watchlist", label: "Watchlist" },
    );
  } else {
    links.push(
      { href: "/auctions", label: "Auctions" },
      { href: "/watchlist", label: "Watchlist" },
      { href: "/bids", label: "My bids" },
    );
  }
  links.push({ href: "/account", label: "Account" });
  const rate = Number(s.usdJpy);

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href={homeFor(user.role)} aria-label={`${s.siteName} home`} style={{ color: "inherit", textDecoration: "none" }}>
            <Brand name={s.siteName} />
          </Link>
          <div className="meta">
            <span>Tokyo <TokyoClock /></span>
            <span>USD/JPY <span className="num">{rate.toFixed(2)}</span></span>
            <span className="who">
              {user.name}
              {user.company && !user.company.isHouse ? ` · ${user.company.name}` : user.role === "superadmin" ? " · Artisbay" : ""}
            </span>
          </div>
          <nav className="nav" aria-label="Main">
            <NavLinks links={links} />
            <form action={signOut}>
              <button type="submit">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
