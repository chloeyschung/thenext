import { z } from "zod";

export const savedPlaceInput = z.strictObject({
  kind: z.enum(["home", "work", "custom"]),
  label: z.string().trim().min(1).max(50),
  addressLabel: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(300).default(""),
  lat: z.number().min(33).max(39),
  lng: z.number().min(124).max(132),
});
export type SavedPlaceInput = z.infer<typeof savedPlaceInput>;
export type SavedPlace = SavedPlaceInput & { id: string };
export const privateHeaders = { "Cache-Control": "private, no-store" };
export function privateJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: privateHeaders });
}
export function writeGuard(request: Request) {
  // Require same-origin JSON writes. No cross-origin form/simple-request mutations.
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return privateJson({ message: "잘못된 요청이에요." }, 403);
  if (request.method !== "DELETE" && !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return privateJson({ message: "잘못된 요청이에요." }, 415);
  return null;
}
export async function readPlaceInput(request: Request) {
  // Bound JSON parsing, including chunked requests without Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return null;
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8192) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const parsed = savedPlaceInput.safeParse(input);
  return parsed.success ? parsed.data : null;
}
