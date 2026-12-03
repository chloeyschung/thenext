"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Mode = "self" | "manual";
const TABS: Array<{ mode: Mode; label: string; path: string }> = [
  { mode: "self", label: "내 정보로 참여", path: "join" },
  { mode: "manual", label: "다른 참여자 추가", path: "add" },
];
// Each mode is its own route so a switch remounts the form and never carries fields across.
// Keyboard focus survives that remount through this one-shot hand-off.
const FOCUS_KEY = "thenext:participation-tab-focus";
function storage() { try { return window.sessionStorage; } catch { return null; } }

export function ParticipationTabs({ base, active, children }: { base: string; active: Mode; children: React.ReactNode }) {
  const router = useRouter();
  const id = useId();
  const [target, setTarget] = useState<Mode | null>(null);
  const tabRefs = useRef<Partial<Record<Mode, HTMLAnchorElement | null>>>({});
  const shown = target ?? active;
  const leaving = shown !== active;
  const panelId = `${id}-panel`;

  useEffect(() => {
    const store = storage();
    if (store?.getItem(FOCUS_KEY) !== active) return;
    store.removeItem(FOCUS_KEY);
    tabRefs.current[active]?.focus();
  }, [active]);

  function select(mode: Mode, fromKeyboard: boolean) {
    if (mode === shown) return;
    setTarget(mode);
    if (fromKeyboard) { storage()?.setItem(FOCUS_KEY, mode); tabRefs.current[mode]?.focus(); }
    router.push(`${base}/${TABS.find(tab => tab.mode === mode)!.path}`);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const index = TABS.findIndex(tab => tab.mode === shown);
    const next = event.key === "ArrowRight" ? (index + 1) % TABS.length
      : event.key === "ArrowLeft" ? (index - 1 + TABS.length) % TABS.length
      : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    select(TABS[next].mode, true);
  }

  return <div className="participation-tabs">
    <div role="tablist" aria-label="참여 방식" className="segmented" data-active={shown}>
      <span className="segmented-indicator" aria-hidden={true} />
      {TABS.map(tab => {
        const selected = tab.mode === shown;
        return <a key={tab.mode} ref={node => { tabRefs.current[tab.mode] = node; }} id={`${id}-${tab.mode}`} role="tab" href={`${base}/${tab.path}`}
          aria-selected={selected} aria-controls={panelId} tabIndex={selected ? 0 : -1} className="segmented-tab"
          onKeyDown={onKeyDown}
          onClick={event => {
            // Let modified clicks open a new tab natively.
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            select(tab.mode, false);
          }}>{tab.label}</a>;
      })}
    </div>
    <div role="tabpanel" id={panelId} aria-labelledby={`${id}-${active}`} inert={leaving} aria-busy={leaving || undefined} className={`tab-panel${leaving ? " is-leaving" : ""}`}>
      {children}
    </div>
  </div>;
}
