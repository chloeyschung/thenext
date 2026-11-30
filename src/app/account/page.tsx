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
  return <main className="app-page account-page">
    <div className="page-heading"><h1>마이페이지</h1></div>
    <section aria-label="내 정보" className="profile-card">
      <div className="profile-heading"><span className="profile-avatar" aria-hidden={true}>{(profile?.name || "나").slice(0, 1)}</span><div className="min-w-0"><h2 className="break-words text-xl font-bold">{profile?.name || "내 정보"}</h2><p className="mt-1 text-sm text-slate-500">함께 정하는 다음 만남</p></div></div>
      {profile ? <><ProfileEditor initialName={profile.name} /><dl className="text-sm"><dt className="text-slate-500">로그인 방식</dt><dd className="mt-1 font-medium">{profile.providers.length ? profile.providers.map(provider => provider === "kakao" ? "카카오" : provider).join(", ") : "연결된 로그인 정보가 없어요"}</dd></dl></> : <p role="status" className="text-sm text-slate-500">내 정보를 불러오지 못했어요. <Link href="/account" prefetch={false} className="text-blue-600 underline">다시 확인하기</Link></p>}
    </section>
    <section aria-label="계정 메뉴" className="settings-list">
      <Link href="/account/places" prefetch={false} className="settings-row"><span><span className="block font-semibold">내 장소 설정</span><span className="mt-1 block text-sm text-slate-500">나만의 출발지와 귀가지</span></span><span aria-hidden="true">›</span></Link>
      <Link href="/meetings" prefetch={false} className="settings-row"><span className="font-semibold">내 모임 보기</span><span aria-hidden="true">›</span></Link>
    </section>
    <Link href="/#create-meeting" className="secondary-button">모임 만들기</Link>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button type="submit" className="min-h-11 text-sm text-slate-500 underline underline-offset-4">로그아웃</button></form>
  </main>;
}
