"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readRecentRooms, RECENT_ROOMS_KEY, type RecentRoom } from "@/lib/meetings/recent";
const CHANGE_EVENT = "thenext-recent-rooms";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(CHANGE_EVENT, callback); };
}
const snapshot = () => JSON.stringify(readRecentRooms());
const serverSnapshot = () => "[]";
export function RecentRooms({ signedIn = false }: { signedIn?: boolean }) {
  const rooms: RecentRoom[] = JSON.parse(useSyncExternalStore(subscribe, snapshot, serverSnapshot));
  function clear() {
    try { window.localStorage.removeItem(RECENT_ROOMS_KEY); window.dispatchEvent(new Event(CHANGE_EVENT)); } catch { /* Storage can be disabled. */ }
  }
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h2 className={signedIn ? "font-semibold text-slate-700" : "text-xl font-bold"}>{signedIn ? "이 브라우저의 최근 모임" : "최근 모임"}</h2>
      {rooms.length > 0 && <button type="button" onClick={clear} className="min-h-11 shrink-0 text-xs text-slate-500 underline">기록 지우기</button>}
    </div>
    {rooms.length > 0 ? <ul className="space-y-2">{rooms.map(room => <li key={room.slug}>
      <Link href={`/room/${room.slug}${room.planId ? `/plans/${room.planId}` : ""}`} prefetch={false} className="meeting-row font-semibold"><span className="min-w-0 flex-1 break-words">{room.name || "이름 없는 모임"}</span><span aria-hidden="true" className="text-slate-400">›</span></Link>
    </li>)}</ul> : <div className="empty-state"><p className="font-semibold text-slate-700">아직 최근 모임이 없어요</p><p className="mt-2 text-sm text-slate-500">새 모임을 만들거나 초대 링크로 참여해보세요.</p></div>}
    <p className="text-xs leading-5 text-slate-400">로그인 없이 만들거나 참여한 모임은 이 브라우저에만 최대 20개, 30일 동안 남아요. 브라우저 기록을 지우면 사라져요.{signedIn && " 계정의 내 모임에는 옮겨지지 않아요."}</p>
  </div>;
}
