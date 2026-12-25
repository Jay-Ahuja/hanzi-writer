import { useState, type ReactNode } from "react";
import type { HanziDb } from "../../db/db.ts";
import type { DueCard } from "../../domain/queue.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { charactersOf } from "../../domain/card.ts";
import { promptParts } from "../../domain/prompt.ts";
import { firstStep, nextStep, type IntroStep } from "../../domain/intro.ts";
import { leniencyFor } from "../../domain/settings.ts";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { gridSize } from "./gridSize.ts";
import { StrokeAnimation } from "./StrokeAnimation.tsx";
import { promptSize } from "./promptSize.ts";
import { ResultScreen } from "./ResultScreen.tsx";
import type { Summary } from "../../domain/session.ts";
import { useStudySession, type Notice } from "./useStudySession.ts";
import { WriteFromMemory, type WritingSettings } from "./WriteFromMemory.tsx";

export function StudyScreen({ db, deckId, onExit }: { db: HanziDb; deckId?: string; onExit(): void }) {
  const { state, notice, canUndo, writing, finishWord, confirmGrade, undo, skipWord, editCardText } =
    useStudySession(db, deckId);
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
            onEditText={(text) => editCardText(state, text)}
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
          writing={writing}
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
  /** How characters are written from memory (settings). */
  writing: WritingSettings;
  undoButton: ReactNode;
  onFinish(characters: CharacterResult[]): void;
  onLoadError(char: string): void;
  onExit(): void;
}

const STEP_TEXT: Record<IntroStep, (char: string) => string> = {
  watch: (c) => `Watch the stroke order of ${c}`,
  trace: (c) => `Trace ${c} over its outline`,
  write: (c) => `Write ${c} from memory`,
};

/**
 * Prompt card, one slot per character, and the grid for the character being written. A new
 * word's characters each go through the intro (watch, trace, then from memory); only the
 * from-memory results are kept for the grade.
 */
function WordWriting({
  current,
  position,
  total,
  size,
  writing,
  undoButton,
  onFinish,
  onLoadError,
  onExit,
}: WordProps) {
  const { card, deck } = current;
  const chars = charactersOf(card.hanzi);
  const { isNew } = current;
  const [done, setDone] = useState<CharacterResult[]>([]);
  const [step, setStep] = useState<IntroStep>(firstStep(isNew));
  const index = done.length;
  // A new word is being learned: show its meaning and pinyin whatever the deck's prompt mode.
  const { english: showEnglish, pinyin: showPinyin } = isNew
    ? { english: true, pinyin: true }
    : promptParts(deck.promptMode);

  /** Watch or trace finished: go on to the next step. Tracing results are not graded. */
  function advance() {
    setStep((s) => nextStep(s) ?? s);
  }

  function completeCharacter(result: CharacterResult) {
    const next = [...done, result];
    setDone(next);
    setStep(firstStep(isNew));
    if (next.length === chars.length) onFinish(next);
  }

  const charPosition = `character ${index + 1} of ${chars.length}`;
  // A new word's grid names its step too (watch, trace, from memory).
  const label = isNew
    ? `${STEP_TEXT[step](chars[index] ?? "")}: writing grid, ${charPosition}`
    : `Writing grid, ${charPosition}`;

  return (
    <>
      <section className="prompt" aria-label="Prompt">
        <PromptMeta deckName={deck.name} position={position} total={total} />
        {isNew && index < chars.length && (
          <p className="intro-step">
            <span className="prompt-new">New word</span>{" "}
            <span data-testid="intro-step" aria-live="polite">
              {STEP_TEXT[step](chars[index])}
            </span>
          </p>
        )}
        {showEnglish && (
          <h1 className={promptSize(`${card.english} ${card.contextNote}`)}>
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
      {index < chars.length &&
        (step === "watch" ? (
          <StrokeAnimation
            key={`${index}-watch`}
            char={chars[index]}
            size={size}
            label={label}
            onDone={advance}
            onLoadError={onLoadError}
          />
        ) : step === "trace" ? (
          <CharacterQuiz
            key={`${index}-trace`}
            char={chars[index]}
            size={size}
            leniency={leniencyFor(writing.strictness)}
            label={label}
            step="trace"
            onComplete={advance}
            onLoadError={onLoadError}
          />
        ) : (
          <WriteFromMemory
            key={`${index}-write`}
            writing={writing}
            char={chars[index]}
            size={size}
            label={label}
            onComplete={completeCharacter}
            onLoadError={onLoadError}
          />
        ))}
      <div className="actions">
        {undoButton}
        <LeaveButton onExit={onExit} />
      </div>
    </>
  );
}
