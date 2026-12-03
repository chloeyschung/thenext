"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

type Props = { slug: string; refreshStatus?: boolean; invitePath?: string };
const subscribeToNothing = () => () => {};

export function ShareLink({ slug, refreshStatus = false, invitePath }: Props) {
  const router = useRouter();
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const url = useSyncExternalStore(
    subscribeToNothing,
    useCallback(() => `${window.location.origin}${invitePath ?? `/room/${slug}/join`}`, [slug, invitePath]),
    () => "",
  );

  async function handleShare() {
    if (!url || lock.current) return;
    lock.current = true;
    setPending(true);
    setMessage("");
    setManualCopy(false);
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: "모임에 참여해주세요", url });
          setMessage("참여 링크를 공유했어요.");
          return;
        } catch (error) {
          if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return;
        }
      }
      await navigator.clipboard.writeText(url);
      setMessage("참여 링크를 복사했어요.");
    } catch {
      setManualCopy(true);
      setMessage("링크를 직접 복사해주세요.");
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-label="참여 링크" className="space-y-2">
      <button type="button" onClick={handleShare} disabled={!url || pending} aria-busy={pending} className="secondary-button w-full gap-2 disabled:opacity-60">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {pending ? "공유 중" : "참여 링크 공유"}
      </button>
      {message && <p role="status" className="text-sm text-slate-600">{message}</p>}
      {manualCopy && <input aria-label="참여 링크 직접 복사" readOnly value={url} onFocus={event => event.currentTarget.select()} className="app-input w-full text-sm" />}
      {refreshStatus && <button type="button" onClick={() => router.refresh()} className="w-full px-4 py-2 text-sm font-medium text-slate-500">참여 현황 새로고침</button>}
    </section>
  );
}
