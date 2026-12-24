import type { ReviewLog } from "../db/db.ts";
import { studyDay } from "./studyDay.ts";

export interface ReviewStats {
  /** Reviews in the current study day. */
  today: number;
  /** Study days in a row with a review, up to today, or to yesterday while today has none yet. */
  streak: number;
  /** All reviews, and how many had their proposed grade overridden. */
  reviews: number;
  overridden: number;
}

/** The numbers that come from the review logs alone (AC23). */
export function reviewStats(
  logs: readonly Pick<ReviewLog, "reviewedAt" | "overridden">[],
  now: Date,
): ReviewStats {
  const perDay = new Map<number, number>();
  let overridden = 0;
  for (const log of logs) {
    const day = studyDay(log.reviewedAt).start.getTime();
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    if (log.overridden) overridden++;
  }
  let day = studyDay(now).start;
  const today = perDay.get(day.getTime()) ?? 0;
  const dayBefore = (start: Date) => studyDay(new Date(start.getTime() - 1)).start;
  if (today === 0) day = dayBefore(day);
  let streak = 0;
  for (; perDay.has(day.getTime()); day = dayBefore(day)) streak++;
  return { today, streak, reviews: logs.length, overridden };
}

export const FORECAST_DAYS = 7;

export interface ForecastDay {
  /** When the study day starts. */
  day: Date;
  due: number;
}

/** Cards due in each of the next 7 study days, today first; overdue cards count under today. */
export function dueForecast(due: readonly Date[], now: Date): ForecastDay[] {
  const days: ForecastDay[] = [];
  let day = studyDay(now);
  for (let i = 0; i < FORECAST_DAYS; i++) {
    const { start, end } = day;
    days.push({ day: start, due: due.filter((d) => d < end && (i === 0 || d >= start)).length });
    day = studyDay(end);
  }
  return days;
}
