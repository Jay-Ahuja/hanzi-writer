import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import type { HanziDb } from "../../db/db.ts";
import { gridSize } from "./gridSize.ts";
import { learnMoreLabel, practiseLabel } from "./moreWords.ts";
import { ResultScreen } from "./ResultScreen.tsx";
import { SessionBar } from "./SessionBar.tsx";
import { SessionDone } from "./SessionDone.tsx";
import type { Summary } from "../../domain/session.ts";
import { useStudySession } from "./useStudySession.ts";
import { useWordAudio } from "./useWordAudio.ts";
import { WordWriting } from "./WordWriting.tsx";

interface Props {
  db: HanziDb;
  /** Study only this deck. */
  deckId?: string;
  /** Start with the next set of new words, though the day's are done (AC55). */
  more?: boolean;
  onExit(): void;
  /** Practise the words of the session that just ended (AC56). */
  onPractise(cardIds: string[]): void;
}

export function StudyScreen({ db, deckId, more = false, onExit, onPractise }: Props) {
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
    learnMore,
  } = useStudySession(db, deckId, more);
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

  // "Learn more" is gone once its first word shows: that word's prompt takes the focus.
  const mainRef = useRef<HTMLElement>(null);
  const focusPrompt = useRef(false);
  useEffect(() => {
    if (!focusPrompt.current || state.kind !== "writing") return;
    focusPrompt.current = false;
    mainRef.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [state.kind]);

  return (
    <main className="app study" ref={mainRef}>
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
          {state.more.length > 0 && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                focusPrompt.current = true;
                void learnMore(state.more);
              }}
            >
              {learnMoreLabel(state.more.length)}
            </button>
          )}
          {state.summary.words > 0 && (
            <button type="button" onClick={() => onPractise(state.summary.cardIds)}>
              {practiseLabel(state.summary.words)}
            </button>
          )}
          <button type="button" className={state.more.length > 0 ? undefined : "primary"} onClick={onExit}>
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
