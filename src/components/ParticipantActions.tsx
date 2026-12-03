"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ParticipantFields, travelComplete, travelFromParticipant, travelPayload, type TravelDraft } from "@/components/ParticipantFields";
import { Spinner } from "@/components/Spinner";
import type { Participant } from "@/types/domain";

type Mode = "idle" | "edit" | "confirm";
const iconButton = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100";

/** Edit/delete controls for one attendee. Rendered only when the server allows it. */
export function ParticipantActions({ slug, planId, participant, children }: { slug: string; planId: string; participant: Participant; children?: React.ReactNode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("idle");
  const [draft, setDraft] = useState<TravelDraft>(() => travelFromParticipant(participant));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const url = `/api/rooms/${slug}/plans/${planId}/participants/${participant.id}`;
  const name = participant.name;

  function open(next: Mode) {
    if (lock.current) return;
    setError(null);
    if (next === "edit") setDraft(travelFromParticipant(participant));
    setMode(next);
  }
  async function send(init: RequestInit) {
    if (lock.current) return;
    lock.current = true; setPending(true); setError(null);
    try {
      const response = await fetch(url, init);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message ?? "저장하지 못했어요. 다시 시도해주세요.");
      }
      setMode("idle");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "저장하지 못했어요. 다시 시도해주세요.");
    } finally { lock.current = false; setPending(false); }
  }
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!travelComplete(draft)) return Promise.resolve();
    return send({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(travelPayload(draft)) });
  }

  return <div className="min-w-0">
    <div className="flex items-start justify-between gap-2">{children}{mode === "idle" && <div className="flex shrink-0 items-center">
      <button type="button" aria-label={`${name} 수정`} title="수정" className={iconButton} onClick={() => open("edit")}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg></button>
      <button type="button" aria-label={`${name} 삭제`} title="삭제" className={iconButton} onClick={() => open("confirm")}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
    </div>}</div>
    {mode === "confirm" && <div role="alertdialog" aria-label={`${name}님 삭제 확인`} className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
      <p className="break-words text-sm font-semibold text-slate-900">{name}님을 삭제할까요?</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={pending} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 disabled:opacity-50" onClick={() => setMode("idle")}>취소</button>
        <button type="button" disabled={pending} aria-busy={pending} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => send({ method: "DELETE" })}>{pending ? <><Spinner />삭제 중</> : "삭제하기"}</button>
      </div>
    </div>}
    {mode === "edit" && <form noValidate onSubmit={save} aria-label={`${name} 정보 수정`} className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <fieldset disabled={pending} className="min-w-0 disabled:opacity-70"><ParticipantFields person={draft} label={name} update={patch => setDraft(current => ({ ...current, ...patch }))} /></fieldset>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={pending} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 disabled:opacity-50" onClick={() => setMode("idle")}>취소</button>
        <button type="submit" disabled={pending || !travelComplete(draft)} aria-busy={pending} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white disabled:opacity-40">{pending ? <><Spinner />저장 중</> : "저장하기"}</button>
      </div>
    </form>}
  </div>;
}
