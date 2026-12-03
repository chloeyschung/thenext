"use client";
import { PlanForm } from "@/components/PlanForm";
export function PlanEditor(props: Parameters<typeof PlanForm>[0]) {
  return <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium text-blue-600">약속 이름과 일시 수정</summary><div className="mt-3"><PlanForm {...props} /></div></details>;
}
