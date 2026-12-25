import { useEffect, useRef } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Meter } from "../../components/Meter.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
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
      <ScreenHeader headingRef={headingRef} onBack={onDone}>
        Stats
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

function StatsView({ stats }: { stats: Stats }) {
  const busiest = Math.max(...stats.forecast.map((f) => f.due));
  return (
    <>
      <dl className="stat-cards">
        <div>
          <dt>
            <Icon name="bolt" />
            Reviews today
          </dt>
          <dd>{stats.today}</dd>
        </div>
        <div>
          <dt>
            <Icon name="flame" />
            Streak
          </dt>
          <dd>{plural(stats.streak, "day")}</dd>
        </div>
        <div>
          <dt>
            <Icon name="target" />
            Grades you changed
          </dt>
          <dd>{overrideText(stats)}</dd>
        </div>
      </dl>
      <h2>Words learned</h2>
      <ul className="stat-rows" aria-label="Words learned">
        {stats.decks.map((d) => (
          <li key={d.id}>
            <span>{d.name}</span>
            <Meter value={d.learned} max={d.words} />
            <span>
              {d.learned} of {d.words}
            </span>
          </li>
        ))}
      </ul>
      <h2>Reviews due</h2>
      <ul className="stat-rows stat-forecast" aria-label="Reviews due">
        {stats.forecast.map(({ day, due }, i) => (
          <li key={day.getTime()}>
            <span>{i === 0 ? "Today" : dayName(day)}</span>
            <Meter value={due} max={busiest} />
            <span>{due}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
