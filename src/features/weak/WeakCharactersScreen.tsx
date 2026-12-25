import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Mascot } from "../../components/Mascot.tsx";
import { ScreenHeader } from "../../components/ScreenHeader.tsx";
import type { HanziDb } from "../../db/db.ts";
import { WEAK_DAYS } from "../../domain/charStats.ts";
import { Practice } from "./Practice.tsx";
import { useWeakCharacters, type WeakRow } from "./useWeakCharacters.ts";

/** Weak characters, weakest first, and practising them (spec Flow 6, AC22). */
export function WeakCharactersScreen({
  db,
  onPractising,
  onDone,
}: {
  db: HanziDb;
  /** Practice started or ended: it has no tab bar. */
  onPractising(practising: boolean): void;
  onDone(): void;
}) {
  const { state, retry } = useWeakCharacters(db);
  const [practising, setPractising] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const practiseRef = useRef<HTMLButtonElement>(null);
  const left = useRef(false);
  // On opening, focus the heading; on coming back from practice, the button that started it.
  useEffect(() => {
    if (practising) left.current = true;
    else (left.current ? practiseRef : headingRef).current?.focus();
  }, [practising]);

  const latestOnPractising = useRef(onPractising);
  useLayoutEffect(() => {
    latestOnPractising.current = onPractising;
  });
  useLayoutEffect(() => {
    latestOnPractising.current(practising);
    return () => latestOnPractising.current(false);
  }, [practising]);

  if (practising && state.kind === "ready") {
    return <Practice rows={state.rows} leniency={state.leniency} onLeave={() => setPractising(false)} />;
  }
  // Which script a character is in matters only when the list has both.
  const mixed = state.kind === "ready" && new Set(state.rows.map((r) => r.script)).size > 1;

  return (
    <main className="app">
      <ScreenHeader headingRef={headingRef} onBack={onDone}>
        Weak characters
      </ScreenHeader>
      {state.kind === "loading" ? (
        <p aria-busy="true">Loading…</p>
      ) : state.kind === "error" ? (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't load your weak characters: {state.message}
          </p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      ) : state.rows.length === 0 ? (
        <div className="mascot-says">
          <Mascot mood="cheer" />
          <p className="bubble">
            No weak characters. When you make a mistake on a character or need a hint, it shows up here for{" "}
            {WEAK_DAYS} days.
          </p>
        </div>
      ) : (
        <>
          <div className="mascot-says">
            <Mascot />
            <p className="bubble">
              Characters you made mistakes on or needed a hint for in the last {WEAK_DAYS} days. Practising
              them doesn't change when your words come up.
            </p>
          </div>
          <button
            type="button"
            className="primary wide"
            ref={practiseRef}
            onClick={() => setPractising(true)}
          >
            Practise
          </button>
          <ol className="weak" aria-label="Weak characters">
            {state.rows.map((r) => (
              <WeakItem key={`${r.script}|${r.char}`} row={r} showScript={mixed} />
            ))}
          </ol>
        </>
      )}
    </main>
  );
}

function WeakItem({ row, showScript }: { row: WeakRow; showScript: boolean }) {
  return (
    <li>
      <span className="weak-char" lang="zh">
        {row.char}
      </span>
      <span className="weak-info">
        <span className="word-pinyin">{row.pinyin}</span> {row.meaning}
        {showScript && ` (${row.script})`}
      </span>
      <span className="weak-count">
        {row.count} {row.count === 1 ? "mistake or hint" : "mistakes or hints"}
      </span>
    </li>
  );
}
