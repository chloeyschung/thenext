import Link from "next/link";
import { auth, signOut } from "@/auth";

export async function SiteHeader() {
  const session = await auth();
  return <header className="site-header">
    <nav aria-label="주 메뉴" className="site-header-inner">
      <Link href="/" aria-label="홈" className="text-xl font-extrabold tracking-tight text-blue-600">thenext<span className="text-blue-300">.</span></Link>
      <div className="header-actions">
        <Link href="/#create-meeting" className="header-create">모임 만들기</Link>
        {session?.user?.id ? <><Link href="/account" prefetch={false} className="header-account">내 계정</Link><form className="header-signout" action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button type="submit">로그아웃</button></form></> : <Link href="/signin" className="header-account">로그인</Link>}
      </div>
    </nav>
  </header>;
}
