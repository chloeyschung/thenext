import { NextResponse } from "next/server";
import { getRoomBySlug, getRoomPlan, listParticipants } from "@/lib/db/queries";
import { protectedRestaurants, protectedResults, storedRestaurants, storedResults, type RestaurantResults } from "@/lib/protections/results";
import { parseResultsQuery } from "@/lib/midpoint/options";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string; planId?: string }> };

const INVALID = "지역 또는 음식 키워드를 확인해 주세요. 음식 키워드는 40자 이내로 입력해 주세요.";

/** Every GET, including refresh flags/prefetches, is a read-only lookup. */
export async function GET(request: Request, { params }: Context) {
  const query = new URL(request.url).searchParams;
  const value = (name: string) => { const all = query.getAll(name); return all.length > 1 ? all : all[0]; };
  const selection = parseResultsQuery({ region: value("region"), food: value("food") });
  if (!selection) return privateJson({ message: INVALID }, 400);
  const scope = await planScope(params);
  if (scope instanceof Response) return scope;
  if (selection.region) {
    const result = await storedRestaurants(scope.id, scope.participants, { region: selection.region, food: selection.food });
    return restaurantResponse(result, scope.participants);
  }
  const result = await storedResults(scope.id, scope.participants);
  return privateJson({ ...result, participants: scope.participants }, result.status === "unavailable" ? 503 : 200);
}

/** Room slug remains the shared capability: guests and account users have the same access. */
export async function POST(request: Request, { params }: Context) {
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const body = await readCalculationInput(request);
  if (!body) return privateJson({ message: "요청 내용을 확인해 주세요." }, 400);
  const selection = body.action === "restaurants" ? parseResultsQuery({ region: body.region, food: body.food }) : {};
  if (!selection || (body.action === "restaurants" && !selection.region)) return privateJson({ message: INVALID }, 400);
  const scope = await planScope(params);
  if (scope instanceof Response) return scope;
  if (selection.region) {
    // Step 2: Kakao place search only. Never routes or reserves TMAP.
    return restaurantResponse(await protectedRestaurants(scope.id, scope.participants, { region: selection.region, food: selection.food }), scope.participants);
  }
  const result = await protectedResults(scope.id, scope.participants, { recalculate: body.action === "recalculate" });
  return NextResponse.json({ ...result, participants: scope.participants }, {
    status: result.status === "busy" ? 409 : result.status === "unavailable" ? 503 : 200,
    headers: { "Cache-Control": "private, no-store", ...(result.status === "busy" ? { "Retry-After": "5" } : {}) },
  });
}

async function planScope(params: Context["params"]) {
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  const participants = await listParticipants(room.roomId ?? room.id, room.id);
  if (participants.length < 2) return privateJson({ message: "최소 2명이 출발지를 입력해야 중간지점을 찾을 수 있어요." }, 409);
  return { id: room.id, participants };
}

function restaurantResponse(result: RestaurantResults, participants: unknown[]) {
  const status = result.status === "unknown-region" ? 404 : result.status === "no-regions" ? 409
    : result.status === "busy" ? 409 : result.status === "unavailable" ? 503 : 200;
  const message = result.status === "unknown-region" ? "저장된 지역 후보에 없는 지역이에요."
    : result.status === "no-regions" ? "먼저 만날 지역을 찾아 주세요." : result.message;
  return NextResponse.json({ ...result, ...(message ? { message } : {}), participants }, {
    status, headers: { "Cache-Control": "private, no-store", ...(result.status === "busy" ? { "Retry-After": "5" } : {}) },
  });
}

type CalculationInput = { action: "calculate" | "recalculate" | "restaurants"; kind?: unknown; region?: unknown; food?: unknown };

async function readCalculationInput(request: Request): Promise<CalculationInput | null> {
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
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    if (body.action === "restaurants") {
      return Object.keys(body).every(key => ["action", "region", "food"].includes(key)) ? body : null;
    }
    // Step 1 accepts the legacy `kind` hint from older open tabs but never region/food.
    if (!["calculate", "recalculate"].includes(body.action)
      || Object.keys(body).some(key => !["action", "kind"].includes(key))
      || (body.kind !== undefined && body.kind !== "restaurant" && body.kind !== "station")) return null;
    return body;
  } catch { return null; }
}
