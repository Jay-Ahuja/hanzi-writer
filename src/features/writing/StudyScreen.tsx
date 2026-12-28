import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import type { HanziDb } from "../../db/db.ts";
import type { DueCard } from "../../domain/queue.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { charactersOf } from "../../domain/card.ts";
import { promptParts } from "../../domain/prompt.ts";
import { firstStep, nextStep, type IntroStep } from "../../domain/intro.ts";
import { leniencyFor } from "../../domain/settings.ts";
import { Glyph } from "./CharacterBox.tsx";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { gridSize } from "./gridSize.ts";
import { StrokeAnimation } from "./StrokeAnimation.tsx";
import { promptSize } from "./promptSize.ts";
import { ResultScreen } from "./ResultScreen.tsx";
import { SessionBar } from "./SessionBar.tsx";
import { SessionDone } from "./SessionDone.tsx";
import { SpeakerButton } from "./SpeakerButton.tsx";
import type { Summary } from "../../domain/session.ts";
import { useStudySession } from "./useStudySession.ts";
import { useWordAudio, type WordAudio } from "./useWordAudio.ts";
import { WriteFromMemory, type WritingSettings } from "./WriteFromMemory.tsx";

export function StudyScreen({ db, deckId, onExit }: { db: HanziDb; deckId?: string; onExit(): void }) {
  const {
    state,
    notice,
    canUndo,
    writing,
    autoplay,
    finishWord,
    confirmGrade,
    undo,
    skipWord,
    editCardText,
  } = useStudySession(db, deckId);
  const [size] = useState(gridSize);
  const onWord = state.kind === "writing" || state.kind === "result";
  const audio = useWordAudio(onWord ? state.current.card : undefined, autoplay);

  // A new word is said once as it appears, on its first character's Watch step, and not again for its
  // later steps or characters (spec 02, Flow 2). `appearing` names one appearance, as WordWriting's key does.
  const appearing =
    state.kind === "writing" && state.current.isNew ? state.current.card.id + state.position : undefined;
  const sayNewWord = useRef(audio.autoplay);
  useLayoutEffect(() => {
    sayNewWord.current = audio.autoplay;
  });
  useEffect(() => {
    if (appearing) sayNewWord.current();
  }, [appearing]);

  return (
    <main className="app study">
      {/* One element for the whole session, so its status line is one live region. */}
      <div className="band session-top">
        {onWord && (
          <SessionBar
            leaveLabel="Leave session"
            onLeave={onExit}
            // A written word already counts: the bar moves as its result shows.
            done={state.position - (state.kind === "writing" ? 1 : 0)}
            position={state.position}
            total={state.total}
          >
            {canUndo && (
              <button type="button" className="icon-button" aria-label="Undo" onClick={() => void undo()}>
                <Icon name="undo" />
              </button>
            )}
          </SessionBar>
        )}
        <div className="session-meta">
          <p role="status" className="notice">
            {audio.failed
              ? "No audio for this word on this device"
              : notice?.kind === "saved"
                ? notice.text
                : ""}
          </p>
          {onWord && <span data-testid="session-deck">{state.current.deck.name}</span>}
        </div>
      </div>
      {notice?.kind === "error" && (
        <p role="alert" className="notice notice-error">
          {notice.text}
        </p>
      )}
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
          characters={state.summary.characters}
        >
          <button type="button" className="primary" onClick={onExit}>
            Home
          </button>
          {canUndo && (
            <button type="button" className="quiet" onClick={() => void undo()}>
              Undo last grade
            </button>
          )}
        </SessionDone>
      ) : state.kind === "result" ? (
        <ResultScreen
          card={state.current.card}
          characters={state.characters}
          proposed={state.proposed}
          saving={state.saving}
          audio={audio}
          onGrade={(grade) => {
            audio.stop();
            void confirmGrade(state, grade);
          }}
          onEditText={(text) => {
            if (audio.failed) audio.stop(); // drops its message, so the status line shows this save
            return editCardText(state, text);
          }}
        />
      ) : (
        <WordWriting
          key={state.current.card.id + state.position}
          current={state.current}
          size={size}
          writing={writing}
          audio={audio}
          // Said here, as the word is finished, so Undo back to its result screen stays quiet.
          onFinish={(chars) => {
            finishWord(state, chars);
            audio.autoplay();
          }}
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

interface WordProps {
  current: DueCard;
  size: number;
  /** How characters are written from memory (settings). */
  writing: WritingSettings;
  /** A new word's speaker button; a review has none before its result screen (AC35). */
  audio: Pick<WordAudio, "playing" | "play">;
  onFinish(characters: CharacterResult[]): void;
  onLoadError(char: string): void;
}

const STEPS: readonly IntroStep[] = ["watch", "trace", "write"];
const STEP_NAME: Record<IntroStep, string> = { watch: "Watch", trace: "Trace", write: "Write" };
const STEP_TEXT: Record<IntroStep, (char: string) => string> = {
  watch: (c) => `Watch the stroke order of ${c}`,
  trace: (c) => `Trace ${c} over its outline`,
  write: (c) => `Write ${c} from memory`,
};

/**
 * The prompt, one slot per character, and the grid for the character being written. A new
 * word's characters each go through the intro (watch, trace, then from memory); only the
 * from-memory results are kept for the grade.
 */
function WordWriting({ current, size, writing, audio, onFinish, onLoadError }: WordProps) {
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

  /**
   * Watch (finished or skipped) or trace finished: go on to the next step. Tracing results are not graded.
   * Only from the step on screen, so a tap just as the animation ends doesn't also skip the trace.
   */
  function advance() {
    setStep((s) => (s === step ? (nextStep(s) ?? s) : s));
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
      <section className="band prompt" aria-label="Prompt">
        {isNew && <p className="prompt-new">New word</p>}
        {showEnglish && (
          <h1 className={promptSize(`${card.english} ${card.contextNote}`)}>
            {card.english}
            {card.contextNote && <span className="prompt-note"> {card.contextNote}</span>}
          </h1>
        )}
        {showPinyin &&
          (isNew ? (
            // Through watch, trace and write, for every character (spec 02, Flow 2).
            <div className="prompt-say">
              <p className="prompt-pinyin">{card.pinyin}</p>
              <SpeakerButton playing={audio.playing} onPlay={audio.play} />
            </div>
          ) : showEnglish ? (
            <p className="prompt-pinyin">{card.pinyin}</p>
          ) : (
            <h1>{card.pinyin}</h1>
          ))}
        {isNew && (
          <ol className="steps" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li
                key={s}
                className={i < STEPS.indexOf(step) ? "step-done" : undefined}
                aria-current={s === step ? "step" : undefined}
              >
                {STEP_NAME[s]}
              </li>
            ))}
          </ol>
        )}
        <ol className={chars.length === 1 && isNew ? "slots visually-hidden" : "slots"} aria-label="Word">
          {chars.map((c, i) => (
            <li
              key={i}
              className={i === index ? "slot slot-current" : "slot"}
              aria-current={i === index ? "step" : undefined}
            >
              {i < index && <Glyph char={c} />}
            </li>
          ))}
        </ol>
      </section>
      {isNew && index < chars.length && (
        <p className="tip" data-testid="intro-step" aria-live="polite">
          {STEP_TEXT[step](chars[index])}
        </p>
      )}
      {index < chars.length &&
        (step === "watch" ? (
          <StrokeAnimation
            key={`${index}-watch`}
            char={chars[index]}
            size={size}
            label={label}
            onDone={advance}
            onSkip={advance}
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
    </>
  );
}
