"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/", label: "홈", path: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" },
  { href: "/meetings", label: "내 모임", path: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0" },
  { href: "/account", label: "마이페이지", path: "M19 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0" },
];

export function BottomNav() {
  const pathname = usePathname();
  if (/^\/room\/[^/]+\/(?:plans\/[^/]+\/)?(join|add|invite)\/?$/.test(pathname)) return null;
  return <nav aria-label="하단 메뉴" className="bottom-nav">
    <div className="bottom-nav-inner">
      {tabs.map(tab => {
        const active = tab.href === "/" ? pathname === "/" : pathname === tab.href || pathname.startsWith(tab.href + "/");
        return <Link key={tab.href} href={tab.href} prefetch={false} aria-current={active ? "page" : undefined} className="tab-link">
          <span className="tab-icon"><svg aria-hidden={true} focusable="false" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={tab.path} /></svg></span>
          <span>{tab.label}</span>
        </Link>;
      })}
    </div>
  </nav>;
}
