import { asc, eq } from "drizzle-orm";

import type { Participant, TransportMode } from "@/types/domain";

import { db } from "./client";
import { homewardPlan } from "../homeward";
import { participants, rooms, type ParticipantRow, type RoomRow } from "./schema";
import { meetingStore } from "../meetings/store";

/**
 * 방 생성. slug 는 고유 제약이 걸려 있어 아주 드물게 충돌할 수 있으므로 몇 번 재시도한다.
 */
export async function createRoom(name: string | null, userId?: string): Promise<RoomRow> {
  return meetingStore.create(name, userId);
}

export async function getRoomBySlug(slug: string): Promise<RoomRow | null> {
  const [row] = await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1);
  return row ?? null;
}

export async function listParticipants(roomId: string): Promise<Participant[]> {
  const rows = await db
    .select()
    .from(participants)
    .where(eq(participants.roomId, roomId))
    .orderBy(asc(participants.createdAt));

  return rows.map(toParticipant);
}

export async function addParticipant(input: {
  participationSource?: "self" | "manual";
  roomId: string;
  name: string;
  addressLabel: string;
  lat: number;
  lng: number;
  transportMode: TransportMode;
  homeAddressLabel?: string;
  homeLat?: number;
  homeLng?: number;
  returnTransportMode?: TransportMode;
}, userId?: string): Promise<Participant> {
  const row = await meetingStore.join(input, userId);
  return toParticipant(row);
}

export function toParticipant(row: ParticipantRow): Participant {
  return {
    id: row.id,
    name: row.name,
    isMember: Boolean(row.participantUserId),
    addressLabel: row.addressLabel,
    lat: row.lat,
    lng: row.lng,
    transportMode: row.transportMode as TransportMode,
    ...homewardPlan({ ...row, transportMode: row.transportMode as TransportMode, returnTransportMode: row.returnTransportMode as TransportMode | null }),
  };
}
