import { CreateRoomForm } from "@/components/CreateRoomForm";
import { MeetingsSection } from "@/components/MeetingsSection";

export default function HomePage() {
  return <main className="app-page home-page">
    <CreateRoomForm />
    <MeetingsSection />
  </main>;
}
