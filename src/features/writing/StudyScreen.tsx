import { useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import { Mascot } from "../../components/Mascot.tsx";
import type { HanziDb } from "../../db/db.ts";
import type { DueCard } from "../../domain/queue.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { charactersOf } from "../../domain/card.ts";
import { promptParts } from "../../domain/prompt.ts";
import { firstStep, nextStep, type IntroStep } from "../../domain/intro.ts";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { gridSize } from "./gridSize.ts";
import { StrokeAnimation } from "./StrokeAnimation.tsx";
import { promptSize } from "./promptSize.ts";
import { ResultScreen } from "./ResultScreen.tsx";
import { SessionBar } from "./SessionBar.tsx";
import { SessionDone, type DoneCard } from "./SessionDone.tsx";
import type { Summary } from "../../domain/session.ts";
import { useStudySession, type Notice } from "./useStudySession.ts";

export function StudyScreen({ db, deckId, onExit }: { db: HanziDb; deckId?: string; onExit(): void }) {
  const { state, notice, canUndo, leniency, finishWord, confirmGrade, undo, skipWord, editCardText } =
    useStudySession(db, deckId);
  const [size] = useState(gridSize);
  const onWord = state.kind === "writing" || state.kind === "result";

  return (
    <main className="app study">
      {onWord && (
        <SessionBar
          leaveLabel="Leave session"
          onLeave={onExit}
          // A written word already counts: the bar moves as its result shows.
          value={state.position - (state.kind === "writing" ? 1 : 0)}
          max={state.total}
          inARow={state.inARow}
        >
          {canUndo && (
            <button type="button" className="icon-button" aria-label="Undo" onClick={() => void undo()}>
              <Icon name="undo" />
            </button>
          )}
        </SessionBar>
      )}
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
        <SessionDone
          title="All done for now"
          text={summaryText(state.summary)}
          cards={doneCards(state.summary)}
        >
          <button type="button" className="primary" onClick={onExit}>
            Home
          </button>
          {canUndo && (
            <button type="button" onClick={() => void undo()}>
              Undo
            </button>
          )}
        </SessionDone>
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
        </>
      ) : (
        <WordWriting
          key={state.current.card.id + state.position}
          current={state.current}
          position={state.position}
          total={state.total}
          size={size}
          leniency={leniency}
          onFinish={(chars) => finishWord(state, chars)}
          onLoadError={(char) => void skipWord(state.current, char)}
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

/** The session in three numbers; none when no word was reviewed. */
function doneCards({ words, reviews, again }: Summary): DoneCard[] {
  if (reviews === 0) return [];
  return [
    { label: "Words", value: String(words), icon: "bolt", colour: "gold" },
    { label: "Reviews", value: String(reviews), icon: "book", colour: "blue" },
    {
      label: "Remembered",
      value: `${Math.round((100 * (reviews - again)) / reviews)}%`,
      icon: "target",
      colour: "green",
    },
  ];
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
  /** Hanzi Writer's stroke tolerance (strictness setting). */
  leniency: number;
  onFinish(characters: CharacterResult[]): void;
  onLoadError(char: string): void;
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
function WordWriting({ current, position, total, size, leniency, onFinish, onLoadError }: WordProps) {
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
        <div className="mascot-says">
          <Mascot />
          <div className="bubble">
            {showEnglish && (
              <h1 className={promptSize(`${card.english} ${card.contextNote}`)}>
                {card.english}
                {card.contextNote && <span className="prompt-note"> {card.contextNote}</span>}
              </h1>
            )}
            {showPinyin &&
              (showEnglish ? <p className="prompt-pinyin">{card.pinyin}</p> : <h1>{card.pinyin}</h1>)}
          </div>
        </div>
      </section>
      <ol className="slots" aria-label="Word">
        {chars.map((c, i) => (
          <li
            key={i}
            className={i === index ? "slot slot-current" : i < index ? "slot slot-done" : "slot"}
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
        ) : (
          <CharacterQuiz
            key={`${index}-${step}`}
            char={chars[index]}
            size={size}
            leniency={leniency}
            label={label}
            step={step}
            onComplete={step === "trace" ? advance : completeCharacter}
            onLoadError={onLoadError}
          />
        ))}
    </>
  );
}
