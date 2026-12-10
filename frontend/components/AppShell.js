"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { ROLE } from "@/lib/format";
import { Avatar, EmptyState, PageLoader } from "@/components/ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/projects", label: "Projects" },
  { href: "/tasks", label: "Tasks" },
  { href: "/users", label: "Users", roles: ["admin"] },
  { href: "/profile", label: "Profile" },
];

export default function AppShell({ children }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (!loading && !user) router.replace("/login"); }, [loading, user, router]);
  useEffect(() => setOpen(false), [pathname]);

  if (loading || !user) return <PageLoader />;

  const links = NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  const blocked = pathname.startsWith("/users") && user.role !== "admin";

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="brand"><span className="brand-mark" />Crewboard</div>
        <nav>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={pathname.startsWith(l.href) ? "active" : ""}>{l.label}</Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <Avatar name={user.name} />
            <div><strong>{user.name}</strong><small>{ROLE[user.role]}</small></div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => { logout(); router.replace("/login"); }}>Sign out</button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <div className="topbar">
          <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Open menu">☰</button>
          <span className="brand-mark" /> <strong>Crewboard</strong>
        </div>
        <main className="content">
          {blocked ? <EmptyState title="You don't have access to this page" hint="Only administrators can manage users." /> : children}
        </main>
      </div>
    </div>
  );
}
