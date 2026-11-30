import { redirect } from "next/navigation";
import Link from "next/link";
import { auth, signIn } from "@/auth";
import { kakaoAvailable } from "@/lib/auth/config";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const params = await searchParams;
  const available = kakaoAvailable();
  const callback = params.callbackUrl;
  const redirectTo = callback?.startsWith("/") && !callback.startsWith("//") && !/[\\\u0000-\u0020\u007f]/.test(callback) ? callback : "/";
  if ((await auth())?.user?.id) redirect(redirectTo);
  return <main className="app-page signin-page">
    <Link href="/" className="back-link"><span aria-hidden="true">←</span> 홈으로</Link>
    <div className="signin-card"><div className="page-heading"><p className="eyebrow">다음 만남은 더 가볍게</p><h1>반가워요</h1><p>내 모임을 한곳에 모으고,<br />자주 가는 장소를 저장해보세요.</p></div>
    <form action={async () => { "use server"; if (!kakaoAvailable()) return; await signIn("kakao", { redirectTo }); }}>
      <button type="submit" disabled={!available} className="w-full rounded-xl bg-[#FEE500] px-5 py-4 font-semibold text-[#191919] disabled:opacity-50">카카오로 계속하기</button>
    </form>
    {!available && <p role="status" className="text-sm text-slate-500">카카오 로그인을 준비하고 있어요. 모임은 로그인 없이도 만들고 참여할 수 있어요.</p>}
    {params.error && <p role="alert" className="text-sm text-red-600">로그인을 마치지 못했어요. 잠시 후 다시 시도해주세요.</p>}
    <Link href="/#create-meeting" className="inline-flex min-h-11 items-center justify-center text-sm text-slate-500 underline underline-offset-4">로그인 없이 모임 만들기</Link></div>
  </main>;
}
