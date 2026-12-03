"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AddressSearchInput } from "@/components/AddressSearchInput";
import { TransportModeToggle } from "@/components/TransportModeToggle";
import { ShareLink } from "@/components/ShareLink";
import { Spinner } from "@/components/Spinner";
import { rememberRoom } from "@/lib/meetings/recent";
import { MAX_MANUAL_PARTICIPANTS } from "@/lib/participants/input";
import type { PlaceSuggestion, TransportMode } from "@/types/domain";

type Draft = { key: string; name: string; place: PlaceSuggestion | null; home: PlaceSuggestion | null; sameHome: boolean; mode: TransportMode; returnMode: TransportMode | null; collapsed: boolean };
const blank = (): Draft => ({ key: crypto.randomUUID(), name: "", place: null, home: null, sameHome: true, mode: "transit", returnMode: null, collapsed: false });
const complete = (p: Draft) => Boolean(p.name.trim() && p.place && (p.sameHome || p.home));

function PersonFields({ person, index, update }: { person: Draft; index: number; update: (patch: Partial<Draft>) => void }) {
  return <div className="space-y-5">
    <label className="block space-y-2"><span className="text-sm font-medium">이름</span><input aria-label={`${index + 1}번째 참여자 이름`} maxLength={50} value={person.name} type="text" onChange={e => update({ name: e.target.value })} placeholder="예: 윤수" className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
    <div className="space-y-2"><p className="text-sm font-medium">출발지</p><AddressSearchInput label={`${index + 1}번째 참여자 출발지`} value={person.place} onChange={place => update({ place })} /></div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">갈 때 이동수단</legend><TransportModeToggle value={person.mode} onChange={mode => update({ mode })} /></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">귀가지</legend><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={person.sameHome} onChange={e => update({ sameHome: e.target.checked })} />출발지와 같아요</label>{!person.sameHome && <AddressSearchInput label={`${index + 1}번째 참여자 귀가지`} value={person.home} onChange={home => update({ home })} />}</fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">돌아올 때 이동수단</legend><TransportModeToggle value={person.returnMode ?? person.mode} onChange={returnMode => update({ returnMode })} /></fieldset>
  </div>;
}

export function ManualParticipantForm({ slug, planId }: { slug: string; planId?: string }) {
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const [people, setPeople] = useState<Draft[]>(() => [blank()]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ count: number; history: "account" | "browser" | "unavailable" } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const request = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorFocus = useRef<number | null>(null);
  useEffect(() => {
    if (pending || errorFocus.current === null) return;
    formRef.current?.querySelector<HTMLElement>(`[data-person-index="${errorFocus.current}"] input`)?.focus();
    errorFocus.current = null;
  }, [pending, error]);
  const update = (key: string, patch: Partial<Draft>) => setPeople(items => items.map(p => p.key === key ? { ...p, ...patch } : p));
  const valid = people.every(complete);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || (!request.current && !valid)) return;
    lock.current = true; setPending(true); setError(null);
    if (!request.current) request.current = JSON.stringify({ requestId: crypto.randomUUID(), participants: people.map(p => {
      const home = p.sameHome ? p.place! : p.home!;
      return { participationSource: "manual", name: p.name.trim(), addressLabel: p.place!.label, lat: p.place!.lat, lng: p.place!.lng, transportMode: p.mode, homeAddressLabel: home.label, homeLat: home.lat, homeLng: home.lng, returnTransportMode: p.returnMode ?? p.mode };
    }) });
    try {
      const response = await fetch(`/api/rooms/${slug}${planId ? `/plans/${planId}` : ""}/participants`, { method: "POST", headers: { "Content-Type": "application/json" }, body: request.current });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 400) {
          request.current = null; setUncertain(false);
          if (typeof data.index === "number" && people[data.index]) {
            update(people[data.index].key, { collapsed: false });
            errorFocus.current = data.index;
          }
        } else setUncertain(true);
        throw new Error(data.message ?? "추가하지 못했어요. 다시 시도해주세요.");
      }
      if (!Array.isArray(data.ids) || data.ids.length !== people.length) throw new Error("저장 결과를 확인하지 못했어요. 다시 시도해주세요.");
      const history = data.savedToAccount ? "account" : rememberRoom({ slug, name: data.roomName ?? null, ...(planId ? { planId } : {}) }) ? "browser" : "unavailable";
      setSaved({ count: data.ids.length, history });
    } catch (caught) {
      if (request.current) setUncertain(true);
      setError(caught instanceof Error ? caught.message : "추가하지 못했어요. 다시 시도해주세요.");
    } finally { lock.current = false; setPending(false); }
  }

  if (saved) return <section className="space-y-5" aria-live="polite">
    <h2 className="text-xl font-semibold">참여자 {saved.count}명을 추가했어요</h2>
    <button type="button" className="min-h-11 w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white" onClick={() => {
      request.current = null; lock.current = false; setPending(false); setUncertain(false); setError(null); setPeople([blank()]); setSaved(null);
    }}>+ 다른 참여자 추가</button>
    <Link href={base} prefetch={false} className="block min-h-11 rounded-xl border border-slate-200 px-4 py-3 text-center font-semibold">{planId ? "약속으로 가기" : "모임으로 가기"}</Link>
    <ShareLink slug={slug} invitePath={planId ? `${base}/join` : undefined} />
    <p className="text-sm text-slate-500">{saved.history === "account" ? "내 모임에서 다시 확인할 수 있어요." : saved.history === "browser" ? "같은 브라우저의 최근 모임에서 30일 동안 다시 확인할 수 있어요." : "이 브라우저에는 기록을 저장할 수 없어요. 참여 링크를 복사해두세요."}</p>
    <Link href="/meetings" className="block min-h-11 py-3 text-center text-sm text-blue-600">{saved.history === "account" ? "내 모임" : "최근 모임"}</Link>
  </section>;

  return <form ref={formRef} noValidate onSubmit={submit} className="space-y-5">
    <fieldset disabled={pending || uncertain} className="min-w-0 space-y-4 disabled:opacity-70">
      {people.map((person, index) => <section key={person.key} data-person-index={index} className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex min-w-0 items-center justify-between gap-2"><button type="button" aria-expanded={!person.collapsed} className="min-h-11 min-w-0 flex-1 text-left font-semibold" onClick={() => update(person.key, { collapsed: !person.collapsed })}><span className="block truncate">{index + 1}. {person.name.trim() || "새 참여자"}</span><span className="text-xs font-normal text-slate-500">{person.collapsed ? "입력 내용 펼치기" : "입력 내용 접기"}</span></button>{people.length > 1 && <button type="button" aria-label={`${index + 1}번째 참여자 삭제`} className="min-h-11 min-w-11 px-2 text-sm text-slate-500" onClick={() => setPeople(items => items.filter(p => p.key !== person.key))}>삭제</button>}</div>
        {person.collapsed ? <p className="break-words text-sm text-slate-600">{complete(person) ? `${person.place!.label} → ${person.sameHome ? person.place!.label : person.home!.label}` : "입력을 완료해주세요."}</p> : <PersonFields person={person} index={index} update={patch => update(person.key, patch)} />}
      </section>)}
      <button type="button" disabled={people.length >= MAX_MANUAL_PARTICIPANTS} className="min-h-11 w-full rounded-xl border border-blue-200 px-4 py-3 font-medium text-blue-700 disabled:opacity-40" onClick={() => setPeople(items => items.length >= MAX_MANUAL_PARTICIPANTS ? items : [...items.map(p => ({ ...p, collapsed: complete(p) })), blank()])}>+ 참여자 추가</button>
      <p className="text-xs text-slate-500" role="status">한 번에 최대 {MAX_MANUAL_PARTICIPANTS}명까지 추가할 수 있어요. ({people.length}/{MAX_MANUAL_PARTICIPANTS})</p>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {uncertain && <p className="text-sm text-slate-600">중복 추가를 막기 위해 입력을 유지했어요. 같은 내용으로 다시 시도하면 저장 결과를 확인할 수 있어요.</p>}
    <button type="submit" disabled={pending || !valid} aria-busy={pending} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-40">{pending ? <><Spinner />추가 중</> : `참여자 ${people.length}명 추가하기`}</button>
  </form>;
}
