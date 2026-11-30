/** 상세 링크는 제공자가 돌려준 카카오 장소 URL만 허용한다. */
export function kakaoPlaceUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.hostname !== "place.map.kakao.com"
      || url.username || url.password || url.port) return undefined;
    return url.href;
  } catch { return undefined; }
}
