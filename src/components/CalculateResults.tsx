"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CandidateOptions } from "@/types/domain";
import { Spinner } from "@/components/Spinner";

export function CalculateResults({ slug, options, hasSavedResult }: {
  slug: string; options: CandidateOptions; hasSavedResult: boolean;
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
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}/results`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: hasSavedResult ? "recalculate" : "calculate", ...options }),
      });
      const data = await response.json();
      if (!response.ok || !["ready", "cached"].includes(data.status)) {
        setMessage(data.message ?? "계산하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setConfirming(false);
      router.refresh(); // Read-only: show the snapshot just saved by POST.
    } catch { setMessage("계산 요청에 실패했어요. 다시 시도해 주세요."); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <section aria-label="추천 계산" className="space-y-3 rounded-xl border p-4" aria-busy={pending}>
    <p className="text-sm text-neutral-600">새로고침·재방문·조건 변경은 저장된 결과만 조회해요. 계산 버튼을 누를 때만 외부 API를 호출하며 호출량이 소진될 수 있어요.</p>
    {hasSavedResult && <p className="text-sm text-neutral-600">기존 결과는 다시 계산에 성공한 경우에만 바뀌어요. 실패하면 기존 결과를 유지해요.</p>}
    {confirming && <p role="status" className="text-sm text-amber-700">이 조건의 기존 결과를 다시 계산할까요? 외부 API를 새로 호출하며 호출량이 소진될 수 있어요.</p>}
    <div className="flex gap-3">
      <button type="button" disabled={pending} onClick={hasSavedResult && !confirming ? () => setConfirming(true) : calculate}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-medium text-white disabled:opacity-60">
        {pending && <Spinner />}{pending ? "추천 계산 중…" : confirming ? "외부 API 호출하고 다시 계산" : hasSavedResult ? "다시 계산" : "추천 계산하기"}
      </button>
      {confirming && <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="rounded-lg border px-4 py-3">취소</button>}
    </div>
    {pending && <p role="status" className="text-sm">경로를 계산하고 결과를 저장하고 있어요. 잠시 기다려 주세요.</p>}
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
  </section>;
}
