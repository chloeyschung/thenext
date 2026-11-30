"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ProfileEditor({ initialName }: { initialName: string | null }) {
  const router = useRouter();
  const [name, setName] = useState(initialName ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setMessage(""); setError("");
    try {
      const response = await fetch("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "닉네임을 저장하지 못했어요.");
      setName(data.profile.name); setMessage("닉네임을 저장했어요."); router.refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "닉네임을 저장하지 못했어요."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={save} className="space-y-3">
    <label htmlFor="profile-name" className="block text-sm font-semibold">닉네임</label>
    <div className="flex flex-wrap gap-2">
      <input id="profile-name" name="name" autoComplete="nickname" value={name} onChange={event => { setName(event.target.value); setMessage(""); }} required maxLength={30} aria-describedby="nickname-help" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3" />
      <button type="submit" disabled={saving || !name.trim()} className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? "저장 중…" : "닉네임 저장"}</button>
    </div>
    <p id="nickname-help" className="text-xs text-slate-500">1~30자 · 변경한 닉네임은 내 계정에 저장돼요.</p>
    {message && <p role="status" className="text-sm text-blue-600">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </form>;
}
