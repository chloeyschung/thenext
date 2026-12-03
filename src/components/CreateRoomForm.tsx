"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { rememberRoom } from "@/lib/meetings/recent";
import { Spinner } from "@/components/Spinner";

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
    <section id="create-meeting" className="create-section">
      <div className="page-heading">
        <p className="eyebrow">우리의 다음 만남</p>
        <h1>어디서 만날까요?</h1>
        <p>
          모두에게 편한 곳, 돌아가는 길까지 함께 찾아요.
        </p>
      </div>

      <div className="create-card">
        <div className="space-y-1"><h2 className="text-lg font-bold">새로운 모임</h2><p className="text-sm text-slate-500">모임과 첫 약속을 함께 만들어요. 날짜는 나중에 정해도 돼요.</p></div>
        <label className="block space-y-2">
          <span className="text-sm font-medium">모임 이름 (선택)</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="예: 금요일 저녁 모임"
            maxLength={100}
            className="app-input w-full"
          />
        </label>

        <button
          type="button"
          onClick={handleCreate}
          disabled={isCreating}
          aria-busy={isCreating}
          className="primary-button w-full gap-2"
        >
          {isCreating ? <><Spinner />만드는 중</> : "모임 만들기"}
        </button>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <p className="text-center text-xs text-slate-500">로그인 없이 바로 시작할 수 있어요</p>
      </div>
    </section>
  );
}
