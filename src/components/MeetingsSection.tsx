import Link from "next/link";
import { auth } from "@/auth";
import { meetingStore } from "@/lib/meetings/store";
import { RecentRooms } from "@/components/RecentRooms";

export async function MeetingsSection() {
  const session = await auth();
  const userId = session?.user?.id;
  let meetings: Awaited<ReturnType<typeof meetingStore.list>> = [];
  let unavailable = false;
  if (userId) {
    try { meetings = await meetingStore.list(userId); } catch { unavailable = true; }
  }
  return <section aria-label={userId ? "내 모임" : "최근 모임"} className="meetings-section space-y-6">
    {userId && <div className="space-y-3">
      <h2 className="text-xl font-bold">내 모임</h2>
      {unavailable ? <p role="status" className="text-sm text-slate-500">내 모임을 불러오지 못했어요. <Link href="/meetings" prefetch={false} className="text-blue-600 underline">다시 확인하기</Link></p> : meetings.length ? <ul className="space-y-2">
        {meetings.map(room => <li key={room.slug}><Link href={`/room/${room.slug}`} prefetch={false} className="meeting-row">
          <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-slate-800">{room.name || "이름 없는 모임"}</span>
          <span className="mt-1 block text-sm text-slate-500">{room.participantCount}명 입력</span></span>
          <span className={`meeting-status ${room.participantCount >= 2 ? "is-ready" : ""}`}>{room.participantCount < 2 ? "참여자 기다리는 중" : "결과 확인 가능"}</span><span aria-hidden="true" className="text-slate-400">›</span>
        </Link></li>)}
      </ul> : <p className="text-sm text-slate-500">로그인한 상태에서 만들거나 참여한 모임이 여기에 보여요.</p>}
    </div>}
    {!userId && <RecentRooms signedIn={false} />}
  </section>;
}
