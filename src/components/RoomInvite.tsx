"use client";
import { useRef, useState } from "react";
import { rememberRoom } from "@/lib/meetings/recent";
import { Spinner } from "@/components/Spinner";
export function RoomInvite({ slug, name, signedIn }: { slug: string; name: string | null; signedIn: boolean }) {
  const [pending,setPending] = useState(false), [message,setMessage] = useState("");
  const lock=useRef(false);
  async function save() {
    if(lock.current) return; lock.current=true; setPending(true); setMessage("");
    try {
      if(signedIn) {
        const response=await fetch(`/api/rooms/${encodeURIComponent(slug)}/membership`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
        if(!response.ok) {setMessage("저장하지 못했어요. 다시 시도해주세요.");return;}
        setMessage("내 모임에 저장했어요.");
      } else setMessage(rememberRoom({slug,name}) ? "이 브라우저에 모임을 저장했어요." : "기록을 저장할 수 없어요. 모임 링크를 복사해주세요.");
    } catch {setMessage("저장하지 못했어요. 다시 시도해주세요.");}
    finally {lock.current=false;setPending(false);}
  }
  return <div className="space-y-2"><button type="button" onClick={save} disabled={pending} className="secondary-button w-full gap-2">{pending ? <><Spinner />저장 중</> : signedIn ? "내 모임에 가입하고 저장" : "이 브라우저에 모임 저장"}</button>{message && <p role="status" className="text-sm text-slate-600">{message}</p>}</div>;
}
