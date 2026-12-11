import { describe, expect, it } from "vitest";
import { DAY_START_HOUR, studyDay } from "./studyDay.ts";

// Vitest runs in America/New_York (vitest.config.ts); these are local times there.
const local = (iso: string) => new Date(iso);

describe("studyDay", () => {
  it("starts at 04:00 by default", () => {
    expect(DAY_START_HOUR).toBe(4);
  });

  it("at 23:00 runs from 04:00 today to 04:00 tomorrow, so a card due at 03:00 tomorrow is due today (AC9)", () => {
    const day = studyDay(local("2026-12-10T23:00:00"));
    expect(day.start).toEqual(local("2026-12-10T04:00:00"));
    expect(day.end).toEqual(local("2026-12-11T04:00:00"));
    expect(local("2026-12-11T03:00:00") < day.end).toBe(true);
  });

  it("at 02:00 still belongs to the previous day (AC9)", () => {
    const day = studyDay(local("2026-12-11T02:00:00"));
    expect(day.start).toEqual(local("2026-12-10T04:00:00"));
    expect(day.end).toEqual(local("2026-12-11T04:00:00"));
  });

  it("resets at 04:00 exactly (AC9)", () => {
    const day = studyDay(local("2026-12-11T04:00:00"));
    expect(day.start).toEqual(local("2026-12-11T04:00:00"));
    expect(day.end).toEqual(local("2026-12-12T04:00:00"));
    expect(studyDay(local("2026-12-11T03:59:59.999")).start).toEqual(local("2026-12-10T04:00:00"));
  });

  it("follows local clock time across a daylight-saving change (a 23-hour day)", () => {
    // US clocks spring forward at 02:00 on 2027-03-14, inside the study day that starts on the 13th.
    const day = studyDay(local("2027-03-13T12:00:00"));
    expect(day.start).toEqual(local("2027-03-13T04:00:00"));
    expect(day.end).toEqual(local("2027-03-14T04:00:00"));
    expect(day.end.getTime() - day.start.getTime()).toBe(23 * 3600_000);
  });

  it("takes another start hour", () => {
    expect(studyDay(local("2026-12-10T05:00:00"), 6).start).toEqual(local("2026-12-09T06:00:00"));
  });
});
