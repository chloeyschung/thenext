import { z } from "zod";
const optionalDate = z.iso.date().refine(value => !value.startsWith("0000-")).nullable().optional().transform(value => value ?? null);
const optionalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional().transform(value => value ?? null);
export const planInputSchema = z.object({
  name: z.string().trim().max(100).nullable().optional().transform(value => value || null),
  scheduledDate: optionalDate,
  scheduledTime: optionalTime,
}).strict().refine(value => !value.scheduledTime || Boolean(value.scheduledDate), { message: "시간을 지정하려면 날짜도 선택해주세요.", path: ["scheduledTime"] });

export function planWhen(plan: { scheduledDate?: string | null; scheduledTime?: string | null }) {
  if (!plan.scheduledDate) return "일시 미정";
  const [year, month, day] = plan.scheduledDate.split("-");
  return `${year}년 ${Number(month)}월 ${Number(day)}일 ${plan.scheduledTime ? plan.scheduledTime.slice(0, 5) + " (한국시간)" : "시간 미정"}`;
}
export function partitionPlans<T extends { scheduledDate?: string | null; scheduledTime?: string | null }>(plans: T[], now = new Date()) {
  // Korean civil times are not browser-local UTC conversions. An unspecified
  // time keeps today's plan upcoming until the end of that actual calendar day.
  const isPast = (plan: T) => Boolean(plan.scheduledDate) && Date.parse(`${plan.scheduledDate}T${plan.scheduledTime ? plan.scheduledTime.slice(0, 5) + ":00" : "23:59:59"}+09:00`) < now.getTime();
  return {
    upcoming: plans.filter(plan => plan.scheduledDate && !isPast(plan)),
    past: plans.filter(isPast),
    undated: plans.filter(plan => !plan.scheduledDate),
  };
}
export const planPath = (slug: string, planId: string) => `/room/${encodeURIComponent(slug)}/plans/${encodeURIComponent(planId)}`;
