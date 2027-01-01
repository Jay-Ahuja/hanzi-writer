import { useState } from "react";
import { charactersOf } from "../../domain/card.ts";
import type { CharacterResult } from "../../domain/grade.ts";
import { firstStep, nextStep, type IntroStep } from "../../domain/intro.ts";
import { promptParts } from "../../domain/prompt.ts";
import type { DueCard } from "../../domain/queue.ts";
import { leniencyFor } from "../../domain/settings.ts";
import { Glyph } from "./CharacterBox.tsx";
import { CharacterQuiz } from "./CharacterQuiz.tsx";
import { promptSize } from "./promptSize.ts";
import { SpeakerButton } from "./SpeakerButton.tsx";
import { StrokeAnimation } from "./StrokeAnimation.tsx";
import type { WordAudio } from "./useWordAudio.ts";
import { WriteFromMemory, type WritingSettings } from "./WriteFromMemory.tsx";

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
export function WordWriting({ current, size, writing, audio, onFinish, onLoadError }: WordProps) {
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
          <h1 tabIndex={-1} className={promptSize(`${card.english} ${card.contextNote}`)}>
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
            <h1 tabIndex={-1}>{card.pinyin}</h1>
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
