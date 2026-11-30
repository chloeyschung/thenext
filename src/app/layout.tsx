import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { BottomNav } from "@/components/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "thenext — 다음 만남을 정하는 곳",
  description:
    "모두의 출발지와 이동수단을 모아 가장 공평한 만남 장소를 찾아주는 서비스",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0"><SiteHeader />{children}<footer className="px-5 py-6 text-center text-xs text-slate-400">함께 정하는 다음 만남, thenext.</footer><BottomNav /></body>
    </html>
  );
}
