import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { profileStore } from "@/lib/profile/store";
import { ProfileEditor } from "@/components/ProfileEditor";

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?callbackUrl=/account");
  let profile;
  try { profile = await profileStore.get(session.user.id); } catch { profile = null; }
  return <main className="mx-auto w-full max-w-xl flex-1 space-y-8 px-5 py-10 sm:py-14">
    <div className="space-y-3"><p className="text-sm font-medium text-blue-600">나의 thenext</p><h1 className="text-3xl font-bold tracking-tight">마이페이지</h1><p className="text-sm text-slate-500">내 정보를 확인하고 자주 가는 장소를 관리해요.</p></div>
    <section aria-label="내 정보" className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-bold">내 정보</h2>
      {profile ? <><ProfileEditor initialName={profile.name} /><dl className="text-sm"><dt className="text-slate-500">로그인 방식</dt><dd className="mt-1 font-medium">{profile.providers.length ? profile.providers.map(provider => provider === "kakao" ? "카카오" : provider).join(", ") : "연결된 로그인 정보가 없어요"}</dd></dl></> : <p role="status" className="text-sm text-slate-500">내 정보를 불러오지 못했어요. <Link href="/account" prefetch={false} className="text-blue-600 underline">다시 확인하기</Link></p>}
    </section>
    <section aria-label="계정 메뉴" className="space-y-3">
      <Link href="/account/places" prefetch={false} className="block rounded-xl border border-slate-200 p-5"><span className="block font-bold">내 장소 설정 →</span><span className="mt-1 block text-sm text-slate-500">집, 회사 등 나만의 출발지와 귀가지 관리</span></Link>
      <Link href="/meetings" prefetch={false} className="block rounded-xl border border-slate-200 p-5 font-bold">내 모임 보기 →</Link>
    </section>
    <Link href="/#create-meeting" className="inline-flex rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700">모임 만들기</Link>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button type="submit" className="text-sm text-slate-500 underline underline-offset-4">로그아웃</button></form>
  </main>;
}
