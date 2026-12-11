import { useState, type ReactNode } from "react";
import type { HanziDb } from "../../db/db.ts";
import type { DueCard } from "../../domain/queue.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { charactersOf } from "../../domain/card.ts";
import { promptParts } from "../../domain/prompt.ts";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { ResultScreen } from "./ResultScreen.tsx";
import type { Summary } from "../../domain/session.ts";
import { useStudySession, type Notice } from "./useStudySession.ts";

/** Grid side: as large as the screen allows, leaving room for the prompt and slots. */
function gridSize(): number {
  return Math.round(Math.max(200, Math.min(480, window.innerWidth - 32, window.innerHeight - 320)));
}

export function StudyScreen({ db, deckId, onExit }: { db: HanziDb; deckId?: string; onExit(): void }) {
  const { state, notice, canUndo, finishWord, confirmGrade, undo, skipWord } = useStudySession(db, deckId);
  const [size] = useState(gridSize);
  const undoButton = canUndo && (
    <button type="button" onClick={() => void undo()}>
      Undo
    </button>
  );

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
          <p>{summaryText(state.summary)}</p>
          <div className="actions">
            {undoButton}
            <button type="button" onClick={onExit}>
              Home
            </button>
          </div>
        </section>
      ) : state.kind === "result" ? (
        <>
          <PromptMeta deckName={state.current.deck.name} position={state.position} total={state.total} />
          <ResultScreen
            card={state.current.card}
            characters={state.characters}
            proposed={state.proposed}
            saving={state.saving}
            onGrade={(grade) => void confirmGrade(state, grade)}
          />
          <div className="actions">
            <LeaveButton onExit={onExit} />
          </div>
        </>
      ) : (
        <WordWriting
          key={state.current.card.id + state.position}
          current={state.current}
          position={state.position}
          total={state.total}
          size={size}
          undoButton={undoButton}
          onFinish={(chars) => finishWord(state, chars)}
          onLoadError={(char) => void skipWord(state.current, char)}
          onExit={onExit}
        />
      )}
    </main>
  );
}

function summaryText({ words, reviews, again }: Summary): string {
  const w = `${words} ${words === 1 ? "word" : "words"} reviewed`;
  const r = reviews === words ? "" : ` (${reviews} reviews)`;
  return `${w}${r}, ${again} graded Again.`;
}

function PromptMeta({ deckName, position, total }: { deckName: string; position: number; total: number }) {
  return (
    <div className="prompt-meta">
      <span>{deckName}</span>
      <span>
        {position} / {total}
      </span>
    </div>
  );
}

function LeaveButton({ onExit }: { onExit(): void }) {
  return (
    <button type="button" className="leave" onClick={onExit}>
      Leave session
    </button>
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
  undoButton: ReactNode;
  onFinish(characters: CharacterResult[]): void;
  onLoadError(char: string): void;
  onExit(): void;
}

/** Prompt card, one slot per character, and the grid for the character being written. */
function WordWriting({
  current,
  position,
  total,
  size,
  undoButton,
  onFinish,
  onLoadError,
  onExit,
}: WordProps) {
  const { card, deck } = current;
  const chars = charactersOf(card.hanzi);
  const [done, setDone] = useState<CharacterResult[]>([]);
  const index = done.length;
  const { english: showEnglish, pinyin: showPinyin } = promptParts(deck.promptMode);

  function completeCharacter(result: CharacterResult) {
    const next = [...done, result];
    setDone(next);
    if (next.length === chars.length) onFinish(next);
  }

  return (
    <>
      <section className="prompt" aria-label="Prompt">
        <PromptMeta deckName={deck.name} position={position} total={total} />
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
      {index < chars.length && (
        <CharacterQuiz
          key={index}
          char={chars[index]}
          size={size}
          label={`Writing grid, character ${index + 1} of ${chars.length}`}
          onComplete={completeCharacter}
          onLoadError={onLoadError}
        />
      )}
      <div className="actions">
        {undoButton}
        <LeaveButton onExit={onExit} />
      </div>
    </>
  );
}
