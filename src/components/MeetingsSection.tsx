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
  return <section aria-label={userId ? "내 모임" : "최근 모임"} className="space-y-5 border-t border-slate-200 pt-8">
    {userId && <div className="space-y-3">
      <h2 className="text-xl font-bold">내 모임</h2>
      {unavailable ? <p role="status" className="text-sm text-slate-500">내 모임을 불러오지 못했어요. <Link href="/meetings" prefetch={false} className="text-blue-600 underline">다시 확인하기</Link></p> : meetings.length ? <ul className="space-y-2">
        {meetings.map(room => <li key={room.slug}><Link href={`/room/${room.slug}`} prefetch={false} className="block rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-blue-300">
          <span className="block font-semibold text-slate-800">{room.name || "이름 없는 모임"}</span>
          <span className="text-sm text-slate-500">{room.participantCount}명 입력 {room.participantCount < 2 ? "— 참여자 기다리는 중" : "— 결과 확인 가능"}</span>
        </Link></li>)}
      </ul> : <p className="text-sm text-slate-500">로그인한 상태에서 만들거나 참여한 모임이 여기에 보여요.</p>}
    </div>}
    <RecentRooms signedIn={Boolean(userId)} />
  </section>;
}
