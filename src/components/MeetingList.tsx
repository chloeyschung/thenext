"use client";

import Link from "next/link";
import { useId, useState } from "react";

type Meeting = { slug: string; name: string | null; participantCount: number; updatedAt: string };
const searchable = (value: string) => value.normalize("NFC").toLocaleLowerCase("ko-KR").replace(/\s/gu, "");

/** Receives the complete account-scoped list in persisted-update order, never a truncated page. */
export function MeetingList({ meetings }: { meetings: Meeting[] }) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const normalized = searchable(query);
  const matching = normalized ? meetings.filter(room => searchable(room.name || "이름 없는 모임").includes(normalized)) : meetings;
  return <div className="meeting-browser">
    <div className="meeting-search">
      <label htmlFor={searchId} className="sr-only">모임 이름 검색</label>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
      <input id={searchId} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="모임 이름으로 검색" autoComplete="off" />
      {query && <button type="button" onClick={() => setQuery("")} aria-label="검색어 지우기">지우기</button>}
    </div>
    <div className="meeting-list-meta"><p role="status" aria-live="polite">{matching.length}개 모임{normalized && <span className="text-slate-400"> / 전체 {meetings.length}개</span>}</p><p>최근 업데이트순</p></div>
    {matching.length > 0 ? <ul className="meeting-list">{matching.map(room => <li key={room.slug}>
      <Link href={`/room/${room.slug}`} prefetch={false} className="meeting-row">
        <span className="meeting-row-content">
          <span className="meeting-name">{room.name || "이름 없는 모임"}</span>
          <span className="meeting-participants">{room.participantCount}명 입력</span>
          <span className="meeting-updated">업데이트 <time dateTime={room.updatedAt} title="한국시간">{new Date(room.updatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></span>
        </span>
        <span className={`meeting-status ${room.participantCount >= 2 ? "is-ready" : ""}`}>{room.participantCount < 2 ? "참여자 기다리는 중" : "결과 확인 가능"}</span>
        <span aria-hidden="true" className="meeting-chevron">›</span>
      </Link>
    </li>)}</ul> : <div className="meeting-list-empty">
      <p className="font-semibold text-slate-800">{meetings.length ? "일치하는 모임이 없어요" : "아직 모임이 없어요"}</p>
      <p className="mt-2 text-sm text-slate-500">{meetings.length ? "다른 이름으로 검색하거나 검색어를 지워보세요." : "로그인한 상태에서 만들거나 참여한 모임이 여기에 보여요."}</p>
      {meetings.length > 0 && <button type="button" className="mt-3 text-sm font-semibold text-blue-600" onClick={() => setQuery("")}>전체 모임 보기</button>}
    </div>}
  </div>;
}
