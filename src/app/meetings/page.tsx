import Link from "next/link";
import { MeetingsSection } from "@/components/MeetingsSection";
export default function MeetingsPage() {
  return <main className="mx-auto w-full max-w-lg flex-1 space-y-6 px-5 py-10">
    <Link href="/#create-meeting" className="inline-flex rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700">모임 만들기</Link>
    <MeetingsSection />
  </main>;
}
