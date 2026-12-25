import { useState } from "react";
import { Icon } from "../../components/Icon.tsx";
import type { Script } from "../../db/db.ts";
import { HSK_LEVELS, hskDeckId, hskLevelName, hskWordCount } from "../../domain/hsk.ts";
import { HskCover } from "./DeckCover.tsx";

const SCRIPTS: readonly { script: Script; label: string }[] = [
  { script: "simplified", label: "Simplified" },
  { script: "traditional", label: "Traditional" },
];

/**
 * A shelf of the HSK levels the learner has no deck for yet, in one script: press a book to add its
 * deck. A level whose deck is turned off isn't here; it is under "Turned off".
 */
export function HskLibrary({
  title,
  script,
  deckIds,
  busy,
  onScript,
  onAdd,
}: {
  title: string;
  script: Script;
  /** Every deck there is, turned off or on. */
  deckIds: ReadonlySet<string>;
  busy: boolean;
  onScript(script: Script): void;
  onAdd(level: number): void;
}) {
  /** The book pressed last; it is being added while `busy`. */
  const [pressed, setPressed] = useState<string | null>(null);
  const levels = HSK_LEVELS.filter((level) => !deckIds.has(hskDeckId(level, script)));
  return (
    <section className="library" aria-label={title}>
      <div className="library-head">
        <h2>{title}</h2>
        <div className="segments" role="group" aria-label="Script">
          {SCRIPTS.map((s) => (
            <button
              key={s.script}
              type="button"
              aria-pressed={s.script === script}
              onClick={() => onScript(s.script)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {levels.length === 0 ? (
        <p>You have every {script} level.</p>
      ) : (
        <ul className="shelf" aria-label="HSK levels to add">
          {levels.map((level) => {
            const id = hskDeckId(level, script);
            return (
              <li key={id}>
                <span className="shelf-words">{hskWordCount(level, script).toLocaleString("en")} words</span>
                <button
                  type="button"
                  className="book"
                  aria-label={`Add ${hskLevelName(level)}`}
                  aria-disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    setPressed(id);
                    onAdd(level);
                  }}
                >
                  <HskCover level={level} script={script}>
                    {busy && pressed === id ? (
                      <span className="cover-badge">Adding…</span>
                    ) : (
                      <span className="cover-add">
                        <Icon name="plus" />
                      </span>
                    )}
                  </HskCover>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
