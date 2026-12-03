"use client";

import { AddressSearchInput } from "@/components/AddressSearchInput";
import { TransportModeToggle } from "@/components/TransportModeToggle";
import type { Participant, PlaceSuggestion, TransportMode } from "@/types/domain";

/** Editable travel plan of one attendee. Departure/homeward and both directions are independent. */
export type TravelDraft = { name: string; place: PlaceSuggestion | null; home: PlaceSuggestion | null; sameHome: boolean; mode: TransportMode; returnMode: TransportMode | null };
export const blankTravel = (): TravelDraft => ({ name: "", place: null, home: null, sameHome: true, mode: "transit", returnMode: null });
export const travelComplete = (p: TravelDraft) => Boolean(p.name.trim() && p.place && (p.sameHome || p.home));

export function travelFromParticipant(p: Participant): TravelDraft {
  const place = { label: p.addressLabel, detail: "", lat: p.lat, lng: p.lng };
  const home = p.homeAddressLabel != null && p.homeLat != null && p.homeLng != null ? { label: p.homeAddressLabel, detail: "", lat: p.homeLat, lng: p.homeLng } : place;
  const sameHome = home.label === place.label && home.lat === place.lat && home.lng === place.lng;
  return { name: p.name, place, home: sameHome ? null : home, sameHome, mode: p.transportMode, returnMode: p.returnTransportMode ?? p.transportMode };
}

/** Request fields only. Account linkage and participation source are never sent from here. */
export function travelPayload(p: TravelDraft) {
  const home = p.sameHome ? p.place! : p.home!;
  return { name: p.name.trim(), addressLabel: p.place!.label, lat: p.place!.lat, lng: p.place!.lng, transportMode: p.mode, homeAddressLabel: home.label, homeLat: home.lat, homeLng: home.lng, returnTransportMode: p.returnMode ?? p.mode };
}

export function ParticipantFields({ person, label, update }: { person: TravelDraft; label: string; update: (patch: Partial<TravelDraft>) => void }) {
  return <div className="space-y-5">
    <label className="block space-y-2"><span className="text-sm font-medium">이름</span><input aria-label={`${label} 이름`} maxLength={50} value={person.name} type="text" onChange={e => update({ name: e.target.value })} placeholder="예: 윤수" className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
    <div className="space-y-2"><p className="text-sm font-medium">출발지</p><AddressSearchInput label={`${label} 출발지`} value={person.place} onChange={place => update({ place })} /></div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">갈 때 이동수단</legend><TransportModeToggle value={person.mode} onChange={mode => update({ mode })} /></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">귀가지</legend><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={person.sameHome} onChange={e => update({ sameHome: e.target.checked })} />출발지와 같아요</label>{!person.sameHome && <AddressSearchInput label={`${label} 귀가지`} value={person.home} onChange={home => update({ home })} />}</fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">돌아올 때 이동수단</legend><TransportModeToggle value={person.returnMode ?? person.mode} onChange={returnMode => update({ returnMode })} /></fieldset>
  </div>;
}
