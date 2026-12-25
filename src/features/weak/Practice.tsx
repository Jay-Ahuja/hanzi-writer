import { useEffect, useRef, useState } from "react";
import { proposeGrade, type CharacterResult } from "../../domain/grade.ts";
import { Mascot } from "../../components/Mascot.tsx";
import { CharacterQuiz } from "../writing/CharacterQuiz.tsx";
import { describeResult } from "../writing/grades.ts";
import { gridSize } from "../writing/gridSize.ts";
import { promptSize } from "../writing/promptSize.ts";
import { SessionBar } from "../writing/SessionBar.tsx";
import { SessionDone } from "../writing/SessionDone.tsx";
import type { WeakRow } from "./useWeakCharacters.ts";

interface Props {
  rows: readonly WeakRow[];
  leniency: number;
  onLeave(): void;
}

/**
 * Write each weak character once from its meaning and pinyin, weakest first. Nothing is saved:
 * no grade, no schedule, no character stats (spec Flow 6, AC22), so it takes no database.
 */
export function Practice({ rows, leniency, onLeave }: Props) {
  const [size] = useState(gridSize);
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0);
  const [results, setResults] = useState<CharacterResult[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const row = rows.at(index);
  const done = row === undefined;
  // Focus the heading when practice starts, ends or starts again; not on every character.
  useEffect(() => headingRef.current?.focus(), [done]);

  // Messages never name the character: the next one can be the same in the other script.
  function written(result: CharacterResult) {
    setResults((r) => [...r, result]);
    setStatus(`Last character: ${describeResult(result)}`);
    setError(null);
    setIndex((i) => i + 1);
  }

  function skip() {
    setStatus("");
    setError("Couldn't load the strokes for the last character. Skipped it.");
    setIndex((i) => i + 1);
  }

  function again() {
    setResults([]);
    setStatus("");
    setError(null);
    setRound((r) => r + 1);
    setIndex(0);
  }

  const clean = results.filter((r) => proposeGrade([r]) === "good").length;

  return (
    <main className="app study">
      {!done && <SessionBar leaveLabel="Leave practice" onLeave={onLeave} value={index} max={rows.length} />}
      <p role="status" className="notice">
        {status}
      </p>
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      {done ? (
        <SessionDone
          title="Practice done"
          headingRef={headingRef}
          text={`${results.length} ${results.length === 1 ? "character" : "characters"} practised, ${clean} without mistakes or hints.`}
          cards={
            results.length === 0
              ? []
              : [
                  { label: "Practised", value: String(results.length), icon: "bolt", colour: "gold" },
                  { label: "Clean", value: String(clean), icon: "target", colour: "green" },
                ]
          }
        >
          <button type="button" className="primary" onClick={again}>
            Practise again
          </button>
          <button type="button" onClick={onLeave}>
            Back to the list
          </button>
        </SessionDone>
      ) : (
        <>
          <section className="prompt" aria-label="Prompt">
            <div className="prompt-meta">
              <span>Practice · {row.script}</span>
              <span>
                {index + 1} / {rows.length}
              </span>
            </div>
            <div className="mascot-says">
              <Mascot />
              <div className="bubble">
                <h1 tabIndex={-1} ref={headingRef} className={promptSize(row.meaning)}>
                  {row.meaning || row.pinyin}
                </h1>
                {row.meaning && <p className="prompt-pinyin">{row.pinyin}</p>}
              </div>
            </div>
          </section>
          <CharacterQuiz
            key={`${round}-${index}`}
            char={row.char}
            size={size}
            leniency={leniency}
            label={`Writing grid, character ${index + 1} of ${rows.length}`}
            onComplete={written}
            onLoadError={skip}
          />
        </>
      )}
    </main>
  );
}
