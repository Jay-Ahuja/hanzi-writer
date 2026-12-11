/** The hour (device-local) when a study day starts (spec decision #27). */
export const DAY_START_HOUR = 4;

/** One study day: [start, end), in device-local time. */
export interface StudyDay {
  start: Date;
  end: Date;
}

/**
 * The study day `now` falls in: from the last `startHour`:00 local time at or before `now` to
 * the next one. Cards due before `end` are due today; new-per-day counts reviews since `start`.
 * Uses the device's current time zone, so a day can be 23 or 25 hours long.
 */
export function studyDay(now: Date, startHour: number = DAY_START_HOUR): StudyDay {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), startHour);
  if (start > now) start.setDate(start.getDate() - 1);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1, startHour);
  return { start, end };
}
