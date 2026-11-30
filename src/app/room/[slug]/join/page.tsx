import { notFound } from "next/navigation";

import { JoinForm } from "@/components/JoinForm";
import { getRoomBySlug } from "@/lib/db/queries";
import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = await getRoomBySlug(slug);
  if (!room) notFound();
  const session = await auth();
  const savedPlaces = session?.user?.id ? await savedPlaceStore.list(session.user.id) : [];

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-6 py-12">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">
          {room.name ?? "모임 중간지점 찾기"}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          출발지·귀가지와 갈 때·돌아올 때 이동수단을 알려주세요. 왕복 부담을 비교해 만날 곳을 찾아드려요.
        </p>
      </header>

      <JoinForm slug={slug} savedPlaces={savedPlaces} />
    </main>
  );
}
