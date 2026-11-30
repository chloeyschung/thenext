import { z } from "zod";
const nicknameInput = z.strictObject({ name: z.string().trim().min(1).max(30).regex(/^[^\u0000-\u001f\u007f]+$/) });
export async function readNicknameInput(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1024) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const parsed = nicknameInput.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  return parsed.success ? parsed.data : null;
}
