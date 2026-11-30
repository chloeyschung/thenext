import { CreateRoomForm } from "@/components/CreateRoomForm";
import { MeetingsSection } from "@/components/MeetingsSection";

export default function HomePage() {
  return <main className="mx-auto w-full max-w-lg flex-1 space-y-10 px-6 py-12">
    <CreateRoomForm />
    <MeetingsSection />
  </main>;
}
