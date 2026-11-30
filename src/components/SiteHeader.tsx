import Link from "next/link";
import { auth, signOut } from "@/auth";

export async function SiteHeader() {
  const session = await auth();
  return <header className="border-b border-slate-100 bg-white">
    <nav aria-label="주 메뉴" className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-4 px-5">
      <Link href="/" className="text-xl font-extrabold tracking-tight text-blue-600">thenext<span className="text-blue-300">.</span></Link>
      <div className="flex items-center gap-3 text-sm">
        <Link href="/meetings" prefetch={false} className="font-semibold text-blue-600">{session?.user?.id ? "내 모임" : "최근 모임"}</Link>
        {session?.user?.id ? <><Link href="/account" className="font-medium text-slate-700">내 장소</Link><form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="text-slate-500" type="submit">로그아웃</button></form></> : <Link href="/signin" className="rounded-full bg-blue-50 px-4 py-2 font-semibold text-blue-700">로그인</Link>}
      </div>
    </nav>
  </header>;
}
