"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CandidateOptions } from "@/types/domain";
import { Spinner } from "@/components/Spinner";

export function CalculateResults({ slug, planId, options, hasSavedResult, resultsHref }: {
  slug: string; planId?: string; options: CandidateOptions; hasSavedResult: boolean; resultsHref?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  async function calculate() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true); setMessage("");
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}${planId ? `/plans/${encodeURIComponent(planId)}` : ""}/results`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: hasSavedResult ? "recalculate" : "calculate", ...options }),
      });
      const data = await response.json();
      if (!response.ok || !["ready", "cached"].includes(data.status)) {
        setMessage(data.status === "busy" ? "다른 참여자가 추천을 찾고 있어요. 잠시 후 다시 확인해주세요." : "지금은 추천 장소를 찾지 못했어요. 잠시 후 다시 시도해주세요.");
        return;
      }
      setConfirming(false);
      if (resultsHref) router.push(resultsHref);
      else router.refresh(); // Read-only: show the snapshot just saved by POST.
    } catch { setMessage("연결이 원활하지 않아요. 잠시 후 다시 시도해주세요."); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <section aria-label="추천 계산" className="space-y-3" aria-busy={pending}>
    {hasSavedResult && <p className="text-sm text-slate-600">다시 찾기에 실패해도 기존 결과는 유지돼요.</p>}
    {confirming && <p role="status" className="text-sm text-amber-800">기존 결과를 새로 찾을까요? 외부 API를 다시 호출하므로 이동시간 조회 한도가 사용될 수 있어요.</p>}
    <div className="flex gap-3">
      <button type="button" disabled={pending} onClick={hasSavedResult && !confirming ? () => setConfirming(true) : calculate}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-60">
        {pending && <Spinner />}{pending ? "추천 장소 찾는 중…" : confirming ? "새로 찾기" : hasSavedResult ? "추천 다시 찾기" : "추천 장소 찾기"}
      </button>
      {confirming && <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="min-h-11 rounded-xl border px-4 py-3">취소</button>}
    </div>
    {!hasSavedResult && !pending && <p className="text-xs text-slate-500">이동시간 조회 한도가 사용될 수 있어요.</p>}
    {pending && <div role="status" className="space-y-3 text-sm text-slate-600"><p>모두가 오가기 편한 장소를 비교하고 있어요. 잠시만 기다려주세요.</p><div className="progress-indeterminate" aria-hidden={true}><span /></div></div>}
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
  </section>;
}
