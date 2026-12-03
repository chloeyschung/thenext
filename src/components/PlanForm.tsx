"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";
import { planPath } from "@/lib/plans/input";
type Initial = { name: string | null; scheduledDate: string | null; scheduledTime: string | null };
export function PlanForm({ slug, planId, initial }: { slug: string; planId?: string; initial?: Initial }) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [date, setDate] = useState(initial?.scheduledDate ?? "");
  const [time, setTime] = useState(initial?.scheduledTime?.slice(0,5) ?? "");
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  const lock = useRef(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (lock.current) return;
    if (time && !date) { setError("시간을 지정하려면 날짜도 선택해주세요."); return; }
    lock.current = true; setPending(true); setError("");
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}/plans${planId ? `/${encodeURIComponent(planId)}` : ""}`, {
        method: planId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || null, scheduledDate: date || null, scheduledTime: time || null }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.message ?? "약속을 저장하지 못했어요."); return; }
      if (planId) { router.refresh(); setError("저장했어요."); }
      else router.push(planPath(slug, data.id));
    } catch { setError("연결이 원활하지 않아요. 다시 시도해주세요."); }
    finally { lock.current = false; setPending(false); }
  }
  return <form onSubmit={submit} className="space-y-5">
    <label className="block space-y-2"><span className="text-sm font-medium">약속 이름 (선택)</span><input type="text" value={name} onChange={e=>setName(e.target.value)} maxLength={100} placeholder="예: 연말 저녁" className="app-input w-full" /></label>
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
      <label className="block min-w-0 space-y-2"><span className="text-sm font-medium">날짜 (선택)</span><input type="date" value={date} onChange={e=>{setDate(e.target.value);if(!e.target.value)setTime("");}} className="app-input block min-w-0 w-full" /></label>
      <label className="block min-w-0 space-y-2"><span className="text-sm font-medium">시간 (선택)</span><input type="time" value={time} onChange={e=>setTime(e.target.value)} disabled={!date} className="app-input block min-w-0 w-full disabled:opacity-50" /></label>
    </div>
    <div className="flex items-center justify-between gap-3 text-sm text-slate-500"><span>{date ? "한국시간" : "일시 미정"}</span><button type="button" onClick={()=>{setDate("");setTime("");}} className="min-h-11 px-2 text-blue-600">일시 지우기</button></div>
    <button type="submit" disabled={pending} aria-busy={pending} className="primary-button w-full gap-2">{pending ? <><Spinner />저장 중</> : planId ? "약속 저장" : "약속 만들기"}</button>
    {error && <p role="status" className="text-sm text-slate-600">{error}</p>}
  </form>;
}
