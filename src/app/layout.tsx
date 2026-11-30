import type { Metadata, Viewport } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { BottomNav } from "@/components/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "thenext — 다음 만남을 정하는 곳",
  description:
    "모두의 출발지와 이동수단을 모아 가장 공평한 만남 장소를 찾아주는 서비스",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#ffffff" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className="h-full antialiased"
    >
      <body className="app-body"><SiteHeader />{children}<BottomNav /></body>
    </html>
  );
}
