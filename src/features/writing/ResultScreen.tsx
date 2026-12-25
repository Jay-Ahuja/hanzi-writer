import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CardTextForm } from "../../components/CardTextForm.tsx";
import { characterInfo } from "../../data/characters.ts";
import { charactersOf, type CardText } from "../../domain/card.ts";
import type { CharacterResult, Grade } from "../../domain/grade.ts";
import { syllables, toneOf } from "../../domain/pinyin.ts";
import type { Card } from "../../db/db.ts";
import { describeResult, GRADE_LABEL, GRADES, whyProposed } from "./grades.ts";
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
  audio: Pick<WordAudio, "available" | "playing" | "play">;
  onGrade(grade: Grade): void;
  /** Save edited English and note; resolves null once saved, or why not. */
  onEditText(text: CardText): Promise<string | null>;
}

/**
 * After the last character: the word in tone colours, a stroke-order replay and breakdown per
 * character, and the four grades with the proposed one highlighted. A clean word (Good proposed)
 * also continues as Good when tapped anywhere outside a button (spec decision #26, #44), except
 * while its English and note are being edited (AC25).
 */
export function ResultScreen({ card, characters, proposed, saving, audio, onGrade, onEditText }: Props) {
  const chars = charactersOf(card.hanzi);
  const split = syllables(card.pinyin, chars.length);
  const clean = proposed === "good";
  const details = useCharacterTable();
  const proposedButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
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
          <p className="result-pinyin" data-testid="result-pinyin">
            {split
              ? split.map((s, i) => (
                  <span key={i} className={`tone-${s.tone}`}>
                    {s.text}
                  </span>
                ))
              : card.pinyin}
          </p>
          {audio.available && <SpeakerButton playing={audio.playing} onPlay={audio.play} />}
        </div>
        <p className="result-english">
          {card.english}
          {card.contextNote && <span className="prompt-note"> {card.contextNote}</span>}
        </p>
      </div>
      {details.kind === "error" && (
        <div className="study-row">
          <p role="alert" className="notice notice-error">
            Couldn't load character details. You can still grade the word.
          </p>
          <button type="button" onClick={details.retry}>
            Try again
          </button>
        </div>
      )}
      <ul className="breakdown" aria-label="Characters">
        {chars.map((c, i) => {
          const info =
            details.kind === "ready" ? characterInfo(details.table, c, split?.[i].text) : undefined;
          const tone = info ? toneOf(info.pinyin) : undefined;
          return (
            <li key={i}>
              <StrokeReplay char={c} />
              <div className="breakdown-text">
                {info ? (
                  <>
                    <p>
                      <strong className={`tone-${tone}`}>{info.pinyin}</strong>{" "}
                      {tone === 5 ? "neutral tone" : `tone ${tone}`}
                    </p>
                    <p>{info.meaning}</p>
                    <p>
                      radical <span lang="zh">{info.radical}</span>
                    </p>
                  </>
                ) : details.kind === "loading" ? (
                  <p aria-busy="true">Loading details…</p>
                ) : details.kind === "error" ? null : (
                  <p>No details for this character.</p>
                )}
              </div>
              <p className="breakdown-result">
                <span className="visually-hidden" lang="zh">
                  {c}:{" "}
                </span>
                {describeResult(characters[i])}
              </p>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        ref={editButton}
        className="link-button"
        aria-expanded={editing}
        onClick={() => setEditing(true)}
      >
        Edit English and note
      </button>
      {editing && (
        <CardTextForm
          hanzi={card.hanzi}
          initial={card}
          opener={editButton}
          onSave={onEditText}
          onClose={() => setEditing(false)}
        />
      )}

      <div className="feedback">
        <p>{whyProposed(characters)}</p>
        <div className="grades" role="group" aria-label="Grade">
          {GRADES.map((g) => (
            <button
              key={g}
              type="button"
              ref={g === proposed ? proposedButton : undefined}
              className={g === proposed ? "grade grade-proposed" : "grade"}
              // aria-disabled, not disabled: the clicked button keeps focus through a failed save.
              aria-disabled={saving || editing}
              onClick={() => grade(g)}
            >
              {GRADE_LABEL[g]}
              {g === proposed && <span className="visually-hidden"> proposed</span>}
            </button>
          ))}
        </div>
        {clean && !editing && (
          <p className="result-continue" style={{ visibility: tappable ? "visible" : "hidden" }}>
            Tap anywhere to continue
          </p>
        )}
      </div>
    </section>
  );
}
