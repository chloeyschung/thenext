"use client";

import { useState } from "react";
import { AddressSearchInput } from "@/components/AddressSearchInput";
import type { SavedPlace } from "@/lib/saved-places/http";
import type { PlaceSuggestion } from "@/types/domain";

export function SavedPlacesManager({ initialPlaces }: { initialPlaces: SavedPlace[] }) {
  const [places, setPlaces] = useState(initialPlaces);
  const [kind, setKind] = useState<SavedPlace["kind"]>("home");
  const [label, setLabel] = useState("");
  const [place, setPlace] = useState<PlaceSuggestion | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const kindName = { home: "집", work: "회사", custom: "내 장소" };

  function reset() { setPlace(null); setLabel(""); setEditingId(null); }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!place || busy || (kind === "custom" && !label.trim())) return;
    setBusy(true); setError(null); setNotice("");
    try {
      const response = await fetch(`/api/account/places${editingId ? `/${editingId}` : ""}`, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, label: label.trim() || kindName[kind], addressLabel: place.label, detail: place.detail, lat: place.lat, lng: place.lng }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message || "저장하지 못했어요.");
      setPlaces(current => editingId ? current.map(item => item.id === editingId ? data.place : item) : [...current, data.place]);
      reset(); setNotice("장소를 저장했어요.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "저장하지 못했어요."); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (busy) return;
    setBusy(true); setError(null); setNotice("");
    try {
      const response = await fetch(`/api/account/places/${id}`, { method: "DELETE" });
      if (!response.ok) { const data = await response.json(); throw Error(data.message || "삭제하지 못했어요."); }
      setPlaces(current => current.filter(item => item.id !== id));
      if (editingId === id) reset();
      setNotice("장소를 삭제했어요.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "삭제하지 못했어요."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-8">
    <section aria-label="저장한 장소" className="space-y-3">
      {places.length === 0 && <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">자주 가는 곳을 저장해두면 다음 모임에서 바로 고를 수 있어요.</div>}
      {places.map(item => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="font-semibold text-slate-900">{item.label}</h2><p className="mt-1 break-words text-sm text-slate-600">{item.addressLabel}</p><p className="mt-1 break-words text-xs text-slate-400">{item.detail}</p></div>
          <span className="shrink-0 rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700">{kindName[item.kind]}</span>
        </div>
        <div className="mt-4 flex justify-end gap-4 text-sm">
          <button type="button" disabled={busy} className="text-slate-600" onClick={() => { setEditingId(item.id); setKind(item.kind); setLabel(item.label); setPlace({ label: item.addressLabel, detail: item.detail, lat: item.lat, lng: item.lng }); setError(null); setNotice(""); }}>수정</button>
          <button type="button" disabled={busy} className="text-red-600" onClick={() => remove(item.id)}>삭제</button>
        </div>
      </article>)}
    </section>
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold">{editingId ? "장소 수정" : "새 장소 저장"}</h2>
      <label className="block space-y-2 text-sm"><span>장소 종류</span><select aria-label="장소 종류" value={kind} disabled={busy} className="w-full rounded-xl border border-slate-200 p-3" onChange={e => setKind(e.target.value as SavedPlace["kind"])}><option value="home">집</option><option value="work">회사</option><option value="custom">내 장소</option></select></label>
      <label className="block space-y-2 text-sm"><span>장소 이름{kind !== "custom" ? " (선택)" : ""}</span><input aria-label="장소 이름" value={label} maxLength={50} disabled={busy} placeholder={kindName[kind]} onChange={e => setLabel(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3" /></label>
      <div className="space-y-2"><p className="text-sm">주소나 장소 검색</p><AddressSearchInput label="저장할 장소" value={place} onChange={setPlace} /></div>
      <div className="flex gap-3">
        {editingId && <button type="button" disabled={busy} className="rounded-xl border border-slate-200 px-4 py-3 text-sm" onClick={reset}>취소</button>}
        <button type="submit" disabled={!place || busy || (kind === "custom" && !label.trim())} className="flex-1 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">{busy ? "저장 중..." : editingId ? "수정 저장" : "장소 저장"}</button>
      </div>
    </form>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <p role="status" className="text-sm text-blue-700">{notice}</p>
  </div>;
}
