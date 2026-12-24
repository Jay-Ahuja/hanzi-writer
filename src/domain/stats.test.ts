import { describe, expect, it } from "vitest";
import { dueForecast, reviewStats } from "./stats.ts";

// Vitest runs in America/New_York (vitest.config.ts); these are local times there.
const at = (iso: string) => new Date(iso);
const review = (iso: string, overridden = false) => ({ reviewedAt: at(iso), overridden });

describe("reviewStats (AC23)", () => {
  const NOON = at("2026-12-20T12:00:00");

  it("counts today's reviews by study day: from 04:00, not midnight", () => {
    const logs = [
      review("2026-12-20T03:59:00"), // still the 19th
      review("2026-12-20T04:00:00"),
      review("2026-12-20T11:00:00"),
    ];
    expect(reviewStats(logs, NOON).today).toBe(2);
    expect(reviewStats(logs, at("2026-12-20T03:59:30")).today).toBe(1);
  });

  it("the streak counts study days in a row with a review, today included", () => {
    const logs = [
      review("2026-12-16T12:00:00"), // the 17th is missing: not part of the streak
      review("2026-12-18T12:00:00"),
      review("2026-12-18T13:00:00"),
      review("2026-12-20T02:00:00"), // at night, still the 19th
      review("2026-12-20T09:00:00"),
    ];
    expect(reviewStats(logs, NOON).streak).toBe(3);
  });

  it("the streak stands until a whole study day is missed", () => {
    const logs = [review("2026-12-18T12:00:00"), review("2026-12-19T12:00:00")];
    expect(reviewStats(logs, NOON).streak).toBe(2); // nothing yet today
    expect(reviewStats(logs, at("2026-12-21T03:59:00")).streak).toBe(2);
    expect(reviewStats(logs, at("2026-12-21T04:00:00")).streak).toBe(0); // the 20th was missed
  });

  it("the streak crosses a daylight-saving change", () => {
    const logs = ["2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15"].map((d) => review(`${d}T12:00:00`));
    expect(reviewStats(logs, at("2027-03-15T13:00:00")).streak).toBe(4);
  });

  it("counts overrides over every review", () => {
    const logs = [review("2026-01-01T12:00:00", true), review("2026-12-20T09:00:00")];
    expect(reviewStats(logs, NOON)).toMatchObject({ reviews: 2, overridden: 1 });
  });

  it("is all zeros with no reviews", () => {
    expect(reviewStats([], NOON)).toEqual({ today: 0, streak: 0, reviews: 0, overridden: 0 });
  });
});

describe("dueForecast (AC23)", () => {
  it("counts due cards per study day for 7 days: overdue under today, later ones left out", () => {
    const due = [
      "2026-12-01T12:00:00", // overdue
      "2026-12-20T18:00:00",
      "2026-12-21T03:59:00", // still today's study day
      "2026-12-21T04:00:00",
      "2026-12-26T12:00:00", // the 7th day
      "2026-12-27T03:00:00",
      "2026-12-27T04:00:00", // the 8th day
    ].map(at);
    const forecast = dueForecast(due, at("2026-12-20T12:00:00"));
    expect(forecast.map((d) => d.due)).toEqual([3, 1, 0, 0, 0, 0, 2]);
    expect(forecast.map((d) => d.day.getDate())).toEqual([20, 21, 22, 23, 24, 25, 26]);
  });

  it("starts from the study day: at 02:00 today is still yesterday's date", () => {
    expect(dueForecast([], at("2026-12-20T02:00:00"))[0].day).toEqual(at("2026-12-19T04:00:00"));
  });
});
