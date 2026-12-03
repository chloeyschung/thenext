import { NextResponse } from "next/server";
import { getRoomBySlug, getRoomPlan, listParticipants } from "@/lib/db/queries";
import { protectedResults, storedResults } from "@/lib/protections/results";
import { parseCandidateQuery } from "@/lib/midpoint/options";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string; planId?: string }> };

/** Every GET, including refresh flags/prefetches, is a read-only lookup. */
export async function GET(request: Request, { params }: Context) {
  const query = new URL(request.url).searchParams;
  const value = (name: string) => { const all = query.getAll(name); return all.length > 1 ? all : all[0]; };
  const options = parseCandidateQuery({ kind: value("kind"), food: value("food") });
  if (!options) return privateJson({ message: "추천 종류 또는 음식종류를 확인해 주세요. 음식종류는 식당 모드에서 40자 이내로 입력해 주세요." }, 400);
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  const participants = await listParticipants(room.roomId ?? room.id, room.id);
  if (participants.length < 2) return privateJson({ message: "최소 2명이 출발지를 입력해야 중간지점을 찾을 수 있어요." }, 409);
  const result = await storedResults(room.id, participants, options);
  return privateJson({ ...result, ...options, participants }, result.status === "unavailable" ? 503 : 200);
}

/** Room slug remains the shared capability: guests and account users have the same access. */
export async function POST(request: Request, { params }: Context) {
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const body = await readCalculationInput(request);
  if (!body) return privateJson({ message: "계산 동작과 추천 조건을 확인해 주세요." }, 400);
  const options = parseCandidateQuery(body);
  if (!options) return privateJson({ message: "추천 종류 또는 음식종류를 확인해 주세요." }, 400);
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  const participants = await listParticipants(room.roomId ?? room.id, room.id);
  if (participants.length < 2) return privateJson({ message: "최소 2명이 출발지를 입력해야 중간지점을 찾을 수 있어요." }, 409);
  const result = await protectedResults(room.id, participants, { ...options, recalculate: body.action === "recalculate" });
  return NextResponse.json({ ...result, ...options, participants }, {
    status: result.status === "busy" ? 409 : result.status === "unavailable" ? 503 : 200,
    headers: { "Cache-Control": "private, no-store", ...(result.status === "busy" ? { "Retry-After": "5" } : {}) },
  });
}

async function readCalculationInput(request: Request): Promise<{ action: "calculate" | "recalculate"; kind?: unknown; food?: unknown } | null> {
  // Bound streamed/chunked bodies as well as declared lengths before parsing JSON.
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = await new Response(bytes).json();
    if (!body || typeof body !== "object" || Array.isArray(body)
      || !["calculate", "recalculate"].includes(body.action)
      || Object.keys(body).some(key => !["action", "kind", "food"].includes(key))) return null;
    return body;
  } catch { return null; }
}
