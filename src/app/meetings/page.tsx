import Link from "next/link";
import { MeetingsSection } from "@/components/MeetingsSection";
export default function MeetingsPage() {
  return <main className="app-page meetings-page">
    <div className="page-heading"><p className="eyebrow">다시 이어가는 만남</p><h1>내 모임</h1><p>만들거나 참여한 모임을 이어서 확인하세요.</p></div>
    <Link href="/#create-meeting" className="primary-button">모임 만들기</Link>
    <MeetingsSection />
  </main>;
}
