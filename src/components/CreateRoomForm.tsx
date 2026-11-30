"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { rememberRoom } from "@/lib/meetings/recent";

export function CreateRoomForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setIsCreating(true);
    setError(null);

    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || null }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message ?? "모임을 만들지 못했어요.");
      }

      const { slug, name: roomName, savedToAccount } = await response.json();
      if (!savedToAccount) rememberRoom({ slug, name: roomName ?? null });
      router.push(`/room/${slug}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "알 수 없는 오류");
      setIsCreating(false);
    }
  }

  return (
    <section id="create-meeting" className="scroll-mt-6 space-y-8">
      <div className="space-y-3">
        <p className="text-sm font-semibold text-blue-600">우리의 다음 만남</p>
        <h1 className="text-4xl font-bold leading-tight tracking-tight">어디서 만나면<br />모두 편할까요?</h1>
        <p className="text-neutral-600 dark:text-neutral-400">
          출발부터 돌아가는 길까지 함께 생각해요.<br />모임을 만들고 친구들에게 링크를 보내보세요.
        </p>
      </div>

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <label className="block space-y-2">
          <span className="text-sm font-medium">모임 이름 (선택)</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="예: 금요일 저녁 모임"
            maxLength={100}
            className="w-full rounded-lg border border-neutral-300 px-4 py-3 outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:focus:border-neutral-300"
          />
        </label>

        <button
          type="button"
          onClick={handleCreate}
          disabled={isCreating}
          className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {isCreating ? "만드는 중..." : "모임 만들기"}
        </button>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-center text-xs text-slate-400">로그인 없이 바로 시작할 수 있어요</p>
      </div>
    </section>
  );
}
