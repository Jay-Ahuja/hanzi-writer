import { useEffect, useRef } from "react";
import type { HanziDb } from "../../db/db.ts";
import type { Stats } from "../../db/stats.ts";
import { useStats } from "./useStats.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "5% (2 of 40 reviews)". */
function overrideText({ reviews, overridden }: Stats): string {
  if (reviews === 0) return "No reviews yet";
  return `${Math.round((100 * overridden) / reviews)}% (${overridden} of ${plural(reviews, "review")})`;
}

const dayName = (d: Date) =>
  d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });

/** Minimal stats (spec Flow 7, AC23). */
export function StatsScreen({ db, onDone }: { db: HanziDb; onDone(): void }) {
  const { state, retry } = useStats(db);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <main className="app">
      <h1 tabIndex={-1} ref={headingRef}>
        Stats
      </h1>
      {state.kind === "loading" ? (
        <p aria-busy="true">Loading…</p>
      ) : state.kind === "error" ? (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't load your stats: {state.message}
          </p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <StatsView stats={state.stats} />
      )}
      <div className="actions">
        <button type="button" onClick={onDone}>
          Back
        </button>
      </div>
    </main>
  );
}

function StatsView({ stats }: { stats: Stats }) {
  return (
    <>
      <dl className="stat-rows">
        <div>
          <dt>Reviews today</dt>
          <dd>{stats.today}</dd>
        </div>
        <div>
          <dt>Streak</dt>
          <dd>{plural(stats.streak, "day")}</dd>
        </div>
        <div>
          <dt>Grades you changed</dt>
          <dd>{overrideText(stats)}</dd>
        </div>
      </dl>
      <h2>Words learned</h2>
      <ul className="stat-rows" aria-label="Words learned">
        {stats.decks.map((d) => (
          <li key={d.id}>
            <span>{d.name}</span>
            <span>
              {d.learned} of {d.words}
            </span>
          </li>
        ))}
      </ul>
      <h2>Reviews due</h2>
      <ul className="stat-rows" aria-label="Reviews due">
        {stats.forecast.map(({ day, due }, i) => (
          <li key={day.getTime()}>
            <span>{i === 0 ? "Today" : dayName(day)}</span>
            <span>{due}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
