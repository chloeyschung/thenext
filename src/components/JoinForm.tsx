"use client";

import Link from "next/link";
import { ShareLink } from "@/components/ShareLink";
import { Spinner } from "@/components/Spinner";
import { rememberRoom } from "@/lib/meetings/recent";
import { useRef, useState } from "react";

import { AddressSearchInput } from "@/components/AddressSearchInput";
import { TransportModeToggle } from "@/components/TransportModeToggle";
import type { SavedPlace } from "@/lib/saved-places/http";
import type { PlaceSuggestion, TransportMode } from "@/types/domain";

type Props = {
  slug: string;
  planId?: string;
  savedPlaces?: SavedPlace[];
  participationSource?: "self" | "manual";
  signedInSelf?: boolean;
  initialName?: string;
  savedPlacesError?: boolean;
};

export function JoinForm({ slug, planId, savedPlaces = [], participationSource = "self", signedInSelf = false, initialName = "", savedPlacesError = false }: Props) {
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const manual = participationSource === "manual";
  const privateSelf = signedInSelf && !manual;
  // Server-resolved initial values only. No late fetch may overwrite an edited draft.
  const [submitted, setSubmitted] = useState<"account" | "browser" | "unavailable" | null>(null);
  const [name, setName] = useState(privateSelf ? initialName : "");
  const [place, setPlace] = useState<PlaceSuggestion | null>(null);
  const [mode, setMode] = useState<TransportMode>("transit");
  const [sameHome, setSameHome] = useState(true);
  const [homePlace, setHomePlace] = useState<PlaceSuggestion | null>(null);
  const [returnMode, setReturnMode] = useState<TransportMode | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLock = useRef(false);

  const home = sameHome ? place : homePlace;
  const canSubmit = name.trim().length > 0 && place !== null && home !== null && !isSubmitting;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!place || !home || !canSubmit || submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch(`/api/rooms/${slug}${planId ? `/plans/${planId}` : ""}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participationSource,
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

      const data = await response.json();
      const saved = data.savedToAccount ? "account" : rememberRoom({ slug, name: data.roomName ?? null, ...(planId ? { planId } : {}) }) ? "browser" : "unavailable";
      setSubmitted(saved);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "알 수 없는 오류");
      setIsSubmitting(false);
      submitLock.current = false;
    }
  }

  function savedPicker(label: string, onChange: (place: PlaceSuggestion | null) => void) {
    if (!privateSelf || savedPlacesError || !savedPlaces.length) return null;
    return <label className="block space-y-1"><span className="text-sm font-medium text-blue-800">내 저장 장소에서 {label} 선택</span><select aria-label={`저장한 장소에서 ${label} 선택`} value="" className="min-h-11 w-full rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-800" onChange={(event) => {
      const saved = savedPlaces.find(item => item.id === event.target.value);
      if (saved) onChange({ label: saved.addressLabel, detail: saved.detail, lat: saved.lat, lng: saved.lng });
    }}>
      <option value="" disabled>저장한 장소에서 선택</option>
      {savedPlaces.map(saved => <option key={saved.id} value={saved.id}>{saved.label} — {saved.addressLabel}</option>)}
    </select></label>;
  }

  if (submitted) return <section className="space-y-5">
    <h2 className="text-xl font-semibold">{manual ? "참여자를 추가했어요" : "제출했어요"}</h2>
    <p className="text-sm text-slate-600">다른 참여자를 기다리는 동안 화면을 나가도 괜찮아요.</p>
    <p className="text-sm text-slate-500">{submitted === "account" ? "내 모임에서 언제든 다시 확인할 수 있어요." : submitted === "browser" ? "같은 브라우저의 최근 모임에서 30일 동안 다시 확인할 수 있어요." : "이 브라우저에는 기록을 저장할 수 없어요. 참여 링크를 복사해두세요."}</p>
    <Link href={base} prefetch={false} className="block rounded-xl bg-blue-600 px-4 py-3 text-center font-semibold text-white">{planId ? "약속으로 가기" : "모임으로 가기"}</Link>
    <ShareLink slug={slug} invitePath={planId ? `${base}/join` : undefined} />
    <Link href="/meetings" className="block text-center text-sm font-medium text-blue-600">{submitted === "account" ? "내 모임" : "최근 모임"}</Link>
  </section>;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {privateSelf && <section aria-label="내 저장 장소" className="space-y-2 rounded-xl bg-blue-50 px-4 py-3 text-sm">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-blue-900">내 저장 장소</h2><Link href="/account/places" prefetch={false} className="min-h-11 inline-flex items-center text-blue-700 underline underline-offset-4">장소 관리</Link></div>
        {savedPlacesError ? <p role="status">저장 장소를 불러오지 못했어요. 직접 입력하거나 <a href={`${base}/join`} className="text-blue-700 underline">다시 확인하기</a></p> : savedPlaces.length ? <p>출발지와 귀가지를 각각 골라주세요.</p> : <p role="status">저장한 장소가 없어요. 장소 관리에서 추가하거나 직접 입력해주세요.</p>}
      </section>}
      <label className="block space-y-2">
        <span className="text-sm font-medium">이름</span>
        <input
          type="text"
          required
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
      <p className="text-xs text-neutral-500">출발지 → 모임 장소 → 귀가지의 이동시간을 비교해요. 실제 출발시각이나 막차를 예측하지 않아요.</p>

      <button
        type="submit"
        disabled={!canSubmit}
        aria-busy={isSubmitting}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 py-3 font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {isSubmitting ? <><Spinner />{manual ? "추가 중" : "제출 중"}</> : manual ? "참여자 추가하기" : "제출하기"}
      </button>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
