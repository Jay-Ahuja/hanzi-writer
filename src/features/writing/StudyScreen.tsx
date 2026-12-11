import { useState } from "react";
import type { HanziDb } from "../../db/db.ts";
import type { DueCard } from "../../db/reviews.ts";
import type { CharacterAttempt } from "../../domain/grade.ts";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { useStudySession, type Notice } from "./useStudySession.ts";

/** Grid side: as large as the screen allows, leaving room for the prompt and slots. */
function gridSize(): number {
  return Math.round(Math.max(200, Math.min(480, window.innerWidth - 32, window.innerHeight - 320)));
}

export function StudyScreen({ db, onExit }: { db: HanziDb; onExit(): void }) {
  const { state, notice, finishWord, skipWord } = useStudySession(db);
  const [size] = useState(gridSize);

  return (
    <main className="app study">
      <NoticeLine notice={notice} />
      {state.kind === "loading" ? (
        <p aria-busy="true">Loading…</p>
      ) : state.kind === "error" ? (
        <>
          <p role="alert">Something went wrong: {state.message}</p>
          <button type="button" onClick={onExit}>
            Home
          </button>
        </>
      ) : state.kind === "done" ? (
        <section className="done">
          <h1>All done for now</h1>
          <p>
            {state.reviewed} {state.reviewed === 1 ? "word" : "words"} reviewed.
          </p>
          <button type="button" onClick={onExit}>
            Home
          </button>
        </section>
      ) : (
        <WordWriting
          key={state.current.card.id + state.position}
          current={state.current}
          position={state.position}
          total={state.total}
          size={size}
          onFinish={(chars) => void finishWord(state.current, chars)}
          onLoadError={(char) => void skipWord(state.current, char)}
          onExit={onExit}
        />
      )}
    </main>
  );
}

function NoticeLine({ notice }: { notice: Notice | null }) {
  return (
    <>
      <p role="status" className="notice">
        {notice?.kind === "saved" ? notice.text : ""}
      </p>
      {notice?.kind === "error" && (
        <p role="alert" className="notice notice-error">
          {notice.text}
        </p>
      )}
    </>
  );
}

interface WordProps {
  current: DueCard;
  position: number;
  total: number;
  size: number;
  onFinish(characters: CharacterAttempt[]): void;
  onLoadError(char: string): void;
  onExit(): void;
}

/** Prompt card, one slot per character, and the grid for the character being written. */
function WordWriting({ current, position, total, size, onFinish, onLoadError, onExit }: WordProps) {
  const { card, deck } = current;
  const chars = Array.from(card.hanzi);
  const [done, setDone] = useState<CharacterAttempt[]>([]);
  const index = done.length;
  const showEnglish = deck.promptMode !== "pinyin";
  const showPinyin = deck.promptMode !== "english";

  function completeCharacter(attempt: CharacterAttempt) {
    const next = [...done, attempt];
    setDone(next);
    if (next.length === chars.length) onFinish(next);
  }

  return (
    <>
      <section className="prompt" aria-label="Prompt">
        <div className="prompt-meta">
          <span>{deck.name}</span>
          <span>
            {position} / {total}
          </span>
        </div>
        {showEnglish && (
          <h1 className="prompt-english">
            {card.english}
            {card.contextNote && <span className="prompt-note"> {card.contextNote}</span>}
          </h1>
        )}
        {showPinyin &&
          (showEnglish ? <p className="prompt-pinyin">{card.pinyin}</p> : <h1>{card.pinyin}</h1>)}
      </section>
      <ol className="slots" aria-label="Word">
        {chars.map((c, i) => (
          <li
            key={i}
            className={i === index ? "slot slot-current" : "slot"}
            aria-current={i === index ? "step" : undefined}
          >
            {i < index ? c : ""}
          </li>
        ))}
      </ol>
      {index < chars.length ? (
        <CharacterQuiz
          key={index}
          char={chars[index]}
          size={size}
          label={`Writing grid, character ${index + 1} of ${chars.length}`}
          onComplete={completeCharacter}
          onLoadError={onLoadError}
        />
      ) : (
        <div className="grid" style={{ width: size, height: size }} aria-busy="true" />
      )}
      <button type="button" className="leave" onClick={onExit}>
        Leave session
      </button>
    </>
  );
}
