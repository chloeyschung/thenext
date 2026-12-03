"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ParticipantFields, blankTravel, travelComplete, travelPayload, type TravelDraft } from "@/components/ParticipantFields";
import { ShareLink } from "@/components/ShareLink";
import { Spinner } from "@/components/Spinner";
import { rememberRoom } from "@/lib/meetings/recent";
import { MAX_MANUAL_PARTICIPANTS } from "@/lib/participants/input";

type Draft = TravelDraft & { key: string; collapsed: boolean };
/** Server-returned public summary of a created row. */
type Added = { id: string; name: string; addressLabel: string; homeAddressLabel: string | null; transportMode: string; returnTransportMode: string | null };
const modeLabel = (mode: string | null) => mode === "car" ? "자동차" : "대중교통";
function readAdded(value: unknown, ids: string[]): Added[] {
  if (!Array.isArray(value)) return [];
  const rows = value.filter((row): row is Added => Boolean(row) && typeof row.id === "string" && typeof row.name === "string" && typeof row.addressLabel === "string" && ids.includes(row.id));
  return rows.map(({ id, name, addressLabel, homeAddressLabel, transportMode, returnTransportMode }) => ({ id, name, addressLabel, homeAddressLabel: homeAddressLabel ?? null, transportMode, returnTransportMode: returnTransportMode ?? null }));
}
const blank = (): Draft => ({ ...blankTravel(), key: crypto.randomUUID(), collapsed: false });
const complete = travelComplete;

export function ManualParticipantForm({ slug, planId }: { slug: string; planId?: string }) {
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const [people, setPeople] = useState<Draft[]>(() => [blank()]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ count: number; added: Added[]; total: number | null; history: "account" | "browser" | "unavailable" } | null>(null);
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
  const [leaving, setLeaving] = useState<string | null>(null);
  function removePerson(key: string) {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setPeople(items => items.filter(p => p.key !== key)); return; }
    setLeaving(key);
    window.setTimeout(() => { setPeople(items => items.filter(p => p.key !== key)); setLeaving(current => current === key ? null : current); }, 160);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || leaving !== null || (!request.current && !valid)) return;
    lock.current = true; setPending(true); setError(null);
    if (!request.current) request.current = JSON.stringify({ requestId: crypto.randomUUID(), participants: people.map(p => ({ participationSource: "manual", ...travelPayload(p) })) });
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
      setSaved({ count: data.ids.length, added: readAdded(data.participants, data.ids), total: typeof data.planParticipantCount === "number" ? data.planParticipantCount : null, history });
    } catch (caught) {
      if (request.current) setUncertain(true);
      setError(caught instanceof Error ? caught.message : "추가하지 못했어요. 다시 시도해주세요.");
    } finally { lock.current = false; setPending(false); }
  }

  if (saved) return <section className="success-panel space-y-5" aria-live="polite">
    <div className="success-heading">
      <span className="success-check" aria-hidden={true}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
      <div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight">참여자 {saved.count}명을 추가했어요</h2>
        {saved.total !== null && <p className="mt-1 text-sm text-slate-500">지금 이 {planId ? "약속" : "모임"}에는 참여자 {saved.total}명이 있어요.</p>}</div>
    </div>
    {saved.added.length > 0 && <ul aria-label="방금 추가한 참여자" className="added-list">
      {saved.added.map((person, index) => <li key={person.id} className="added-card enter-card" style={{ animationDelay: `${Math.min(index, 5) * 40}ms` }}>
        <span className="added-avatar" aria-hidden={true}>{person.name.trim().slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{person.name}</p>
          <p className="added-route">{person.addressLabel}{person.homeAddressLabel && person.homeAddressLabel !== person.addressLabel ? <> → {person.homeAddressLabel}</> : null}</p>
          <p className="added-modes"><span>갈 때 {modeLabel(person.transportMode)}</span><span>올 때 {modeLabel(person.returnTransportMode ?? person.transportMode)}</span></p>
        </div>
      </li>)}
    </ul>}
    <button type="button" className="primary-button w-full" onClick={() => {
      request.current = null; lock.current = false; setPending(false); setUncertain(false); setError(null); setPeople([blank()]); setSaved(null);
    }}>+ 다른 참여자 추가</button>
    <Link href={base} prefetch={false} className="secondary-button w-full">{planId ? "약속에서 참여자 보기" : "모임으로 가기"}</Link>
    <ShareLink slug={slug} invitePath={planId ? `${base}/join` : undefined} />
    <p className="text-sm text-slate-500">{saved.history === "account" ? "내 모임에서 다시 확인할 수 있어요." : saved.history === "browser" ? "같은 브라우저의 최근 모임에서 30일 동안 다시 확인할 수 있어요." : "이 브라우저에는 기록을 저장할 수 없어요. 참여 링크를 복사해두세요."}</p>
    <Link href="/meetings" className="text-link block min-h-11 py-3 text-center text-sm text-blue-600">{saved.history === "account" ? "내 모임" : "최근 모임"}</Link>
  </section>;

  return <form ref={formRef} noValidate onSubmit={submit} className="space-y-5">
    <fieldset disabled={pending || uncertain} className="min-w-0 space-y-4 disabled:opacity-70">
      {people.map((person, index) => <section key={person.key} data-person-index={index} aria-hidden={leaving === person.key || undefined} className={`person-card enter-card${leaving === person.key ? " is-leaving" : ""} min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4`}>
        <div className="flex min-w-0 items-center justify-between gap-2"><button type="button" aria-expanded={!person.collapsed} className="pressable min-h-11 min-w-0 flex-1 rounded-lg text-left font-semibold" onClick={() => update(person.key, { collapsed: !person.collapsed })}><span className="block truncate">{index + 1}. {person.name.trim() || "새 참여자"}</span><span className="text-xs font-normal text-slate-500">{person.collapsed ? "입력 내용 펼치기" : "입력 내용 접기"}</span></button>{people.length > 1 && <button type="button" aria-label={`${index + 1}번째 참여자 삭제`} disabled={leaving !== null} className="icon-button text-sm text-slate-500" onClick={() => removePerson(person.key)}>삭제</button>}</div>
        {person.collapsed ? <p className="break-words text-sm text-slate-600">{complete(person) ? `${person.place!.label} → ${person.sameHome ? person.place!.label : person.home!.label}` : "입력을 완료해주세요."}</p> : <ParticipantFields person={person} label={`${index + 1}번째 참여자`} update={patch => update(person.key, patch)} />}
      </section>)}
      <button type="button" disabled={people.length >= MAX_MANUAL_PARTICIPANTS} className="secondary-button w-full disabled:opacity-40" onClick={() => setPeople(items => items.length >= MAX_MANUAL_PARTICIPANTS ? items : [...items.map(p => ({ ...p, collapsed: complete(p) })), blank()])}>+ 참여자 추가</button>
      <p className="text-xs text-slate-500" role="status">한 번에 최대 {MAX_MANUAL_PARTICIPANTS}명까지 추가할 수 있어요. ({people.length}/{MAX_MANUAL_PARTICIPANTS})</p>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {uncertain && <p className="text-sm text-slate-600">중복 추가를 막기 위해 입력을 유지했어요. 같은 내용으로 다시 시도하면 저장 결과를 확인할 수 있어요.</p>}
    <button type="submit" disabled={pending || !valid || leaving !== null} aria-busy={pending} className="primary-button w-full gap-2 disabled:opacity-40">{pending ? <><Spinner />추가 중</> : `참여자 ${people.length}명 추가하기`}</button>
  </form>;
}
