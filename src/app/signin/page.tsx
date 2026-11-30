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
  return <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
    <div className="space-y-3"><p className="text-sm font-semibold text-blue-600">다음 만남은 더 가볍게</p><h1 className="text-3xl font-bold tracking-tight">반가워요</h1><p className="text-sm leading-6 text-slate-500">자주 가는 장소를 나만의 목록에 저장하고,<br />모임에 참여할 때 바로 골라보세요.</p></div>
    <form action={async () => { "use server"; if (!kakaoAvailable()) return; await signIn("kakao", { redirectTo }); }}>
      <button type="submit" disabled={!available} className="w-full rounded-xl bg-[#FEE500] px-5 py-4 font-semibold text-[#191919] disabled:opacity-50">카카오로 계속하기</button>
    </form>
    {!available && <p role="status" className="text-sm text-slate-500">카카오 로그인을 준비하고 있어요. 모임은 로그인 없이도 만들고 참여할 수 있어요.</p>}
    {params.error && <p role="alert" className="text-sm text-red-600">로그인을 마치지 못했어요. 잠시 후 다시 시도해주세요.</p>}
    <Link href="/" className="text-center text-sm text-slate-500 underline underline-offset-4">로그인 없이 모임 만들기</Link>
  </main>;
}
