"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function BottomNav() {
  const pathname = usePathname();
  return <nav aria-label="하단 메뉴" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
    <div className="mx-auto grid max-w-lg grid-cols-3">
      {([{ href: "/", label: "홈" }, { href: "/meetings", label: "내 모임" }, { href: "/account", label: "마이페이지" }]).map(tab => {
        const active = tab.href === "/" ? pathname === "/" : pathname === tab.href || pathname.startsWith(tab.href + "/");
        return <Link key={tab.href} href={tab.href} prefetch={false} aria-current={active ? "page" : undefined} className={`px-3 py-4 text-center text-sm font-semibold ${active ? "text-blue-600" : "text-slate-500"}`}>{tab.label}</Link>;
      })}
    </div>
  </nav>;
}
