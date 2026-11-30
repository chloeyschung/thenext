"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AddressSearchInput } from "@/components/AddressSearchInput";
import { TransportModeToggle } from "@/components/TransportModeToggle";
import type { SavedPlace } from "@/lib/saved-places/http";
import type { PlaceSuggestion, TransportMode } from "@/types/domain";

type Props = {
  slug: string;
  savedPlaces?: SavedPlace[];
};

export function JoinForm({ slug, savedPlaces = [] }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [place, setPlace] = useState<PlaceSuggestion | null>(null);
  const [mode, setMode] = useState<TransportMode>("transit");
  const [sameHome, setSameHome] = useState(true);
  const [homePlace, setHomePlace] = useState<PlaceSuggestion | null>(null);
  const [returnMode, setReturnMode] = useState<TransportMode | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const home = sameHome ? place : homePlace;
  const canSubmit = name.trim().length > 0 && place !== null && home !== null && !isSubmitting;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!place || !home || !canSubmit) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch(`/api/rooms/${slug}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          addressLabel: place.label,
          lat: place.lat,
          lng: place.lng,
          transportMode: mode,
          homeAddressLabel: home.label,
          homeLat: home.lat,
          homeLng: home.lng,
          returnTransportMode: returnMode ?? mode,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message ?? "제출하지 못했어요.");
      }

      router.push(`/room/${slug}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "알 수 없는 오류");
      setIsSubmitting(false);
    }
  }

  function savedPicker(label: string, onChange: (place: PlaceSuggestion | null) => void) {
    if (!savedPlaces.length) return null;
    return <select aria-label={`저장한 장소에서 ${label} 선택`} value="" className="w-full rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-800" onChange={(event) => {
      const saved = savedPlaces.find(item => item.id === event.target.value);
      if (saved) onChange({ label: saved.addressLabel, detail: saved.detail, lat: saved.lat, lng: saved.lng });
    }}>
      <option value="" disabled>저장한 장소에서 선택</option>
      {savedPlaces.map(saved => <option key={saved.id} value={saved.id}>{saved.label} — {saved.addressLabel}</option>)}
    </select>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <label className="block space-y-2">
        <span className="text-sm font-medium">이름</span>
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="예: 윤수"
          maxLength={50}
          className="w-full rounded-lg border border-neutral-300 px-4 py-3 outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:focus:border-neutral-300"
        />
      </label>

      <div className="space-y-2">
        <span className="text-sm font-medium">출발지</span>
        {savedPicker("출발지", setPlace)}
        <AddressSearchInput value={place} onChange={setPlace} />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">갈 때 이동수단</legend>
        <TransportModeToggle value={mode} onChange={setMode} />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">귀가지 (모임 후 도착할 곳)</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={sameHome} onChange={(event) => setSameHome(event.target.checked)} />
          출발지와 같아요
        </label>
        {!sameHome && <>{savedPicker("귀가지", setHomePlace)}<AddressSearchInput value={homePlace} onChange={setHomePlace} label="귀가지" /></>}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">돌아올 때 이동수단</legend>
        <TransportModeToggle value={returnMode ?? mode} onChange={setReturnMode} />
      </fieldset>
      <p className="text-xs text-neutral-500">출발지 → 모임 장소 → 귀가지의 이동시간을 비교해요. 실제 출발시각·모임 종료시각·막차를 예측하지 않아요.</p>

      <button
        type="submit"
        disabled={!canSubmit}
        className="w-full rounded-lg bg-neutral-900 px-4 py-3 font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {isSubmitting ? "제출 중..." : "제출하기"}
      </button>

      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
