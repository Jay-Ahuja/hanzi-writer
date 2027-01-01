import { useEffect, useRef, useState } from "react";
import type { HanziDb } from "../../db/db.ts";
import { charactersOf } from "../../domain/card.ts";
import { proposeGrade, type CharacterResult } from "../../domain/grade.ts";
import { gridSize } from "./gridSize.ts";
import { ResultScreen } from "./ResultScreen.tsx";
import { SessionBar } from "./SessionBar.tsx";
import { SessionDone } from "./SessionDone.tsx";
import { usePracticeWords } from "./usePracticeWords.ts";
import { useWordAudio } from "./useWordAudio.ts";
import { WordWriting } from "./WordWriting.tsx";

interface Props {
  db: HanziDb;
  /** Only this deck's words. */
  deckId?: string;
  /** Only these cards: the words of the session that just ended. Default: the words reviewed last. */
  cardIds?: readonly string[];
  onExit(): void;
}

/**
 * Write learned words again, each once, at any time (AC56). Nothing is saved: no grade, no schedule,
 * no character stats, as when practising weak characters (AC22). Only reads the database.
 */
export function WordPractice({ db, deckId, cardIds, onExit }: Props) {
  const { state, retry } = usePracticeWords(db, deckId, cardIds);
  const [size] = useState(gridSize);
  const [round, setRound] = useState(0);
  const [index, setIndex] = useState(0);
  /** The word on screen as just written; null while it is being written. */
  const [written, setWritten] = useState<CharacterResult[] | null>(null);
  /** The words written this round, each with whether it had no mistakes or hints. */
  const [results, setResults] = useState<{ hanzi: string; clean: boolean }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const ready = state.kind === "ready" ? state : null;
  const words = ready?.words ?? [];
  const word = words.at(index);
  const audio = useWordAudio(word?.card, ready?.settings.autoplay ?? false);

  // Each word's prompt and the end take focus, since the button that led there is gone. The result
  // screen focuses its own button.
  const onResult = written !== null;
  useEffect(() => {
    if (!onResult) mainRef.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [state.kind, round, index, onResult]);

  function next() {
    audio.stop(); // the next word can have the same sound, in the other script: it wouldn't stop by itself
    setWritten(null);
    setIndex((i) => i + 1);
  }

  function again() {
    setRound((r) => r + 1);
    setIndex(0);
    setResults([]);
    setError(null);
  }

  const home = (className?: string) => (
    <button type="button" className={className} onClick={onExit}>
      Home
    </button>
  );

  return (
    <main className="app study" ref={mainRef}>
      <div className="band session-top">
        {word && (
          <SessionBar
            leaveLabel="Leave practice"
            onLeave={onExit}
            done={index + (written ? 1 : 0)}
            position={index + 1}
            total={words.length}
          />
        )}
        <div className="session-meta">
          <p role="status" className="notice">
            {audio.failed ? "No audio for this word on this device" : ""}
          </p>
          {word && <span>Practice · {word.deck.name}</span>}
        </div>
      </div>
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      {state.kind === "loading" ? (
        <p aria-busy="true">Loading…</p>
      ) : state.kind === "error" ? (
        <>
          <p role="alert">Couldn't load the words to practise: {state.message}</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
          {home("quiet")}
        </>
      ) : words.length === 0 ? (
        <SessionDone
          title="Nothing to practise yet"
          text="Words you have learned show up here."
          characters={[]}
        >
          {home("primary")}
        </SessionDone>
      ) : !word ? (
        <SessionDone
          title="Practice done"
          text={`${results.length} ${results.length === 1 ? "word" : "words"} practised, ${results.filter((r) => r.clean).length} without mistakes or hints.`}
          characters={[...new Set(results.flatMap((r) => charactersOf(r.hanzi)))]}
        >
          <button type="button" className="primary" onClick={again}>
            Practise again
          </button>
          {home("quiet")}
        </SessionDone>
      ) : written ? (
        <ResultScreen
          card={word.card}
          characters={written}
          proposed={proposeGrade(written)}
          saving={false}
          audio={audio}
          practice
          onGrade={next}
        />
      ) : (
        <WordWriting
          key={`${round}-${index}`}
          current={word}
          size={size}
          writing={state.settings}
          audio={audio}
          onFinish={(chars) => {
            setWritten(chars);
            setResults((r) => [...r, { hanzi: word.card.hanzi, clean: proposeGrade(chars) === "good" }]);
            setError(null);
            audio.autoplay();
          }}
          onLoadError={(char) => {
            setError(`Couldn't load the strokes for ${char}. Skipped ${word.card.hanzi}.`);
            next();
          }}
        />
      )}
    </main>
  );
}
