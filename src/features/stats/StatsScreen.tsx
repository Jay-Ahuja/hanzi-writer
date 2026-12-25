import { useEffect, useRef } from "react";
import { Meter } from "../../components/Meter.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import type { HanziDb } from "../../db/db.ts";
import type { Stats } from "../../db/stats.ts";
import { useStats } from "./useStats.ts";

const shortDay = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short" });
const longDay = (d: Date) =>
  d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

/** Minimal stats (spec Flow 7, AC23). */
export function StatsScreen({ db }: { db: HanziDb }) {
  const { state, retry } = useStats(db);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <main className="app">
      <ScreenHeader title="Stats" headingRef={headingRef}>
        {state.kind === "ready" && <BigNumbers stats={state.stats} />}
      </ScreenHeader>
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
    </main>
  );
}

function BigNumbers({ stats: { streak, today, reviews, overridden } }: { stats: Stats }) {
  return (
    <dl className="big-numbers">
      <div>
        <dt>day streak</dt>
        <dd>{streak}</dd>
      </div>
      <div>
        <dt>{today === 1 ? "review" : "reviews"} today</dt>
        <dd>{today}</dd>
      </div>
      {/* The share means nothing before the first review. */}
      {reviews > 0 && (
        <div>
          <dt>
            grades you changed{" "}
            <span className="visually-hidden">
              ({overridden} of {reviews} {reviews === 1 ? "review" : "reviews"})
            </span>
          </dt>
          <dd>{Math.round((100 * overridden) / reviews)}%</dd>
        </div>
      )}
    </dl>
  );
}

function StatsView({ stats }: { stats: Stats }) {
  const busiest = Math.max(1, ...stats.forecast.map((f) => f.due));
  return (
    <>
      <h2>Words learned</h2>
      <ul className="learned" aria-label="Words learned">
        {stats.decks.map((d) => (
          <li key={d.id}>
            <span>{d.name}</span>
            <span>
              {d.learned} of {d.words}
            </span>
            <Meter value={d.learned} max={d.words} />
          </li>
        ))}
      </ul>
      <h2>Reviews due</h2>
      <ul className="forecast" aria-label="Reviews due">
        {stats.forecast.map(({ day, due }, i) => (
          <li key={day.getTime()} title={`${longDay(day)}: ${due} due`}>
            <span>{i === 0 ? "Today" : shortDay(day)}</span>
            <span className="forecast-bar" style={{ height: `${(100 * due) / busiest}px` }} />
            <span>{due}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
