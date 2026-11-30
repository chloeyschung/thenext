import Link from "next/link";
import { auth } from "@/auth";
import { meetingStore } from "@/lib/meetings/store";
import { RecentRooms } from "@/components/RecentRooms";
import { MeetingList } from "@/components/MeetingList";

export async function MeetingsSection({ showHeading = true }: { showHeading?: boolean } = {}) {
  const session = await auth();
  const userId = session?.user?.id;
  let meetings: Awaited<ReturnType<typeof meetingStore.list>> = [];
  let unavailable = false;
  if (userId) {
    try { meetings = await meetingStore.list(userId); } catch { unavailable = true; }
  }
  return <section aria-label={userId ? "내 모임" : "최근 모임"} className="meetings-section">
    {userId && <>
      {showHeading && <h2 className="mb-4 font-bold">내 모임</h2>}
      {unavailable ? <div className="meeting-list-empty" role="status"><p className="font-semibold">내 모임을 불러오지 못했어요.</p><Link href="/meetings" prefetch={false} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-blue-600">다시 확인하기</Link></div> : <MeetingList meetings={meetings.map(room => ({ ...room, updatedAt: room.updatedAt.toISOString() }))} />}
    </>}
    {!userId && <RecentRooms signedIn={false} />}
  </section>;
}
