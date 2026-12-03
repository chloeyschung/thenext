"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";

/**
 * Explicit step-2 action: Kakao place search near a saved region (no routing).
 * The POST stores a snapshot; navigation then only reads it.
 */
export function RestaurantFinder({ slug, planId, resultsPath, regionId, label = "식당 찾기", food, withFoodInput = false }: {
  slug: string; planId?: string; resultsPath: string; regionId: string; label?: string; food?: string; withFoodInput?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(food ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  async function find() {
    if (inFlight.current) return;
    const keyword = withFoodInput ? value.trim().replace(/\s+/g, " ") : "";
    if (keyword.length > 40) { setMessage("음식 키워드는 40자 이내로 입력해 주세요."); return; }
    inFlight.current = true;
    setPending(true); setMessage("");
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}${planId ? `/plans/${encodeURIComponent(planId)}` : ""}/results`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restaurants", region: regionId, ...(keyword ? { food: keyword } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !["ready", "cached"].includes(data.status)) {
        setMessage(data.status === "busy" ? "다른 참여자가 찾고 있어요. 잠시 후 다시 시도해 주세요." : "식당을 찾지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      const query = new URLSearchParams({ region: regionId, ...(keyword ? { food: keyword } : {}) });
      router.push(`${resultsPath}?${query}`, { scroll: false });
      router.refresh();
    } catch { setMessage("연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요."); }
    finally { inFlight.current = false; setPending(false); }
  }

  const button = <button type={withFoodInput ? "submit" : "button"} disabled={pending} onClick={withFoodInput ? undefined : find}
    className={withFoodInput ? "primary-button shrink-0 gap-2" : "secondary-button w-full gap-2"}>
    {pending && <Spinner />}{pending ? "찾는 중…" : label}
  </button>;

  return <div className="space-y-2" aria-busy={pending}>
    {withFoodInput ? <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void find(); }}>
      <label htmlFor={`food-${regionId}`} className="sr-only">음식 키워드</label>
      <input id={`food-${regionId}`} name="food" maxLength={40} value={value} onChange={event => setValue(event.target.value)}
        placeholder="음식 키워드 (선택) 예: 국수" className="app-input min-w-0 flex-1" />
      {button}
    </form> : button}
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
  </div>;
}
