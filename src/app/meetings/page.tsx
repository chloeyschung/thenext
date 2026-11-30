import Link from "next/link";
import { MeetingsSection } from "@/components/MeetingsSection";
export default function MeetingsPage() {
  return <main className="app-page meetings-page">
    <header className="meetings-heading"><div><h1>내 모임</h1><p>함께 만드는 다음 만남</p></div><Link href="/#create-meeting" className="primary-button">모임 만들기</Link></header>
    <MeetingsSection showHeading={false} />
  </main>;
}
