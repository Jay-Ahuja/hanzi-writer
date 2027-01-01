import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CardTextForm } from "../../components/CardTextForm.tsx";
import { Icon } from "../../components/Icon.tsx";
import { characterInfo } from "../../data/characters.ts";
import { charactersOf, type CardText } from "../../domain/card.ts";
import { proposeGrade, type CharacterResult, type Grade } from "../../domain/grade.ts";
import { syllables, toneOf } from "../../domain/pinyin.ts";
import { comesBack } from "../../domain/schedule.ts";
import type { Card } from "../../db/db.ts";
import { describeResult, GRADE_LABEL, GRADES, whyProposed } from "./grades.ts";
import { resultLayout } from "./gridSize.ts";
import { SpeakerButton } from "./SpeakerButton.tsx";
import { StrokeReplay } from "./StrokeReplay.tsx";
import { useCharacterTable } from "./useCharacterTable.ts";
import type { WordAudio } from "./useWordAudio.ts";

/** Before a tap anywhere counts: a second tap on Check, or a late stroke, mustn't save a grade. */
const TAP_AFTER_MS = 600;

interface Props {
  card: Card;
  characters: CharacterResult[];
  proposed: Grade;
  saving: boolean;
  audio: Pick<WordAudio, "playing" | "play">;
  /** Practice (AC56): one Continue button instead of the grades; it calls onGrade with the proposed one. */
  practice?: boolean;
  onGrade(grade: Grade): void;
  /** Save edited English and note; resolves null once saved, or why not. Without it they can't be edited. */
  onEditText?(text: CardText): Promise<string | null>;
}

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

/**
 * The window's size, read again when its width changes: the device turned, or a split view. Not for
 * its height alone, which changes as a phone browser's bars come and go while the page scrolls.
 */
function useViewport() {
  const [size, setSize] = useState(viewport);
  useEffect(() => {
    const resized = () => setSize((old) => (old.width === window.innerWidth ? old : viewport()));
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, []);
  return size;
}

/**
 * After the last character: the word in tone colours, then the characters just written, large and in
 * the colour of how each went (green, amber, red: Good, Hard, Again), with a stroke-order replay and
 * breakdown each, and the four grades with the proposed one in its colour (spec decision #90). A clean
 * word (Good proposed) also continues as Good when tapped anywhere outside a button (spec decision #26, #44), except
 * while its English and note are being edited (AC25).
 */
export function ResultScreen({
  card,
  characters,
  proposed,
  saving,
  audio,
  practice = false,
  onGrade,
  onEditText,
}: Props) {
  const chars = charactersOf(card.hanzi);
  const split = syllables(card.pinyin, chars.length);
  const clean = proposed === "good";
  const details = useCharacterTable();
  const proposedButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const layout = resultLayout(chars.length, useViewport());
  const [shownAt] = useState(() => new Date());
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [tappable, setTappable] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTappable(true), TAP_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  const latestOnGrade = useRef(onGrade);
  useLayoutEffect(() => {
    latestOnGrade.current = onGrade;
  });

  useEffect(() => {
    // The grades stick to the bottom, always in view: scrolling to them would only hide the word.
    proposedButton.current?.focus({ preventScroll: true });
  }, []);

  // A clean word continues as Good on a tap anywhere on the page outside a button. A pointer
  // shortcut; keyboard users have the focused Good button.
  useEffect(() => {
    if (!clean || !tappable || saving || editing) return;
    const tapAnywhere = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("button")) return;
      latestOnGrade.current("good");
    };
    document.addEventListener("click", tapAnywhere);
    return () => document.removeEventListener("click", tapAnywhere);
  }, [clean, tappable, saving, editing]);

  // While English and note are being edited the grades wait, so a stray tap can't drop the edit.
  function grade(g: Grade) {
    if (!saving && !editing) onGrade(g);
  }

  return (
    <section className="result" aria-label="Result">
      <div className="band result-top">
        <h1 className="result-word" lang="zh">
          {chars.map((c, i) => (
            <span key={i} className={split ? `tone-${split[i].tone}` : undefined}>
              {c}
            </span>
          ))}
        </h1>
        <div className="result-say">
          {onEditText && (
            <button
              type="button"
              ref={editButton}
              className="icon-button"
              aria-label="Edit English and note"
              aria-expanded={editing}
              onClick={() => setEditing(true)}
            >
              <Icon name="edit" />
            </button>
          )}
          <p className="result-pinyin" data-testid="result-pinyin">
            {split
              ? split.map((s, i) => (
                  <span key={i} className={`tone-${s.tone}`}>
                    {s.text}
                  </span>
                ))
              : card.pinyin}
          </p>
          <SpeakerButton playing={audio.playing} onPlay={audio.play} />
        </div>
        <p className="result-english">
          {card.english}
          {card.contextNote && <span className="prompt-note"> {card.contextNote}</span>}
        </p>
      </div>
      {editing && onEditText && (
        <CardTextForm
          hanzi={card.hanzi}
          initial={card}
          opener={editButton}
          onSave={onEditText}
          onClose={() => setEditing(false)}
        />
      )}
      {details.kind === "error" && (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't load character details. You can still {practice ? "go on" : "grade the word"}.
          </p>
          <button type="button" onClick={details.retry}>
            Try again
          </button>
        </div>
      )}
      <ul className={layout.columns ? "breakdown breakdown-columns" : "breakdown"} aria-label="Characters">
        {chars.map((c, i) => {
          const info =
            details.kind === "ready" ? characterInfo(details.table, c, split?.[i].text) : undefined;
          const tone = info ? toneOf(info.pinyin) : undefined;
          return (
            <li
              key={i}
              className={`graded-${proposeGrade([characters[i]])}`}
              // At least the grid's width, and wide enough for the details where the grid is small.
              style={layout.columns ? { maxWidth: `max(${layout.size}px, 22rem)` } : undefined}
            >
              <StrokeReplay char={c} size={layout.size} />
              <div className="breakdown-text">
                <p className="breakdown-result">
                  <span className="visually-hidden" lang="zh">
                    {c}:{" "}
                  </span>
                  {describeResult(characters[i])}
                </p>
                {info ? (
                  <>
                    <p className="breakdown-facts">
                      <span>
                        {/* A word of one character has its pinyin right above. */}
                        {chars.length > 1 && (
                          <>
                            <strong className={`tone-${tone}`}>{info.pinyin}</strong>{" "}
                          </>
                        )}
                        {tone === 5 ? "neutral tone" : `tone ${tone}`}
                      </span>
                      <span>
                        radical <span lang="zh">{info.radical}</span>
                      </span>
                    </p>
                    <p>{info.meaning}</p>
                  </>
                ) : details.kind === "loading" ? (
                  <p aria-busy="true">Loading details…</p>
                ) : details.kind === "error" ? null : (
                  <p>No details for this character.</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="feedback">
        {/* Hidden, not gone, so the grades never move under a finger. */}
        {clean ? (
          <p style={{ visibility: tappable && !editing ? "visible" : "hidden" }}>Tap anywhere to continue</p>
        ) : (
          <p>{practice ? "Practising doesn't change when this word comes back." : whyProposed(characters)}</p>
        )}
        {practice ? (
          <button
            type="button"
            className="primary wide"
            ref={proposedButton}
            onClick={() => onGrade(proposed)}
          >
            Continue
          </button>
        ) : (
          <div className="grades" role="group" aria-label="Grade">
            {GRADES.map((g) => {
              const back = comesBack(card.fsrs, shownAt, g);
              return (
                <button
                  key={g}
                  aria-describedby={`${id}-${g}`}
                  type="button"
                  ref={g === proposed ? proposedButton : undefined}
                  className={g === proposed ? `grade grade-proposed graded-${g}` : "grade"}
                  // aria-disabled, not disabled: the clicked button keeps focus through a failed save.
                  aria-disabled={saving || editing}
                  onClick={() => grade(g)}
                >
                  <span>{GRADE_LABEL[g]}</span>
                  {g === proposed && <span className="visually-hidden"> proposed</span>}
                  <span className="grade-back" aria-hidden="true">
                    {back}
                  </span>
                  <span id={`${id}-${g}`} hidden>
                    comes back {back === "today" ? back : `in ${back}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
