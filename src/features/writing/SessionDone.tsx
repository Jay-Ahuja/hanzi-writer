import type { ReactNode, Ref } from "react";
import { CharacterBox } from "./CharacterBox.tsx";

/** Characters shown at most; the rest are only counted. */
const SHOWN = 20;

/** The end of a session: how it went, and the characters written in it. */
export function SessionDone({
  title,
  text,
  characters,
  headingRef,
  children,
}: {
  title: string;
  /** The session in numbers, as a sentence. */
  text: string;
  /** Each character written, once; none when nothing was written. */
  characters: readonly string[];
  headingRef?: Ref<HTMLHeadingElement>;
  /** The buttons. */
  children: ReactNode;
}) {
  const more = characters.length - SHOWN;
  return (
    <section className="done band">
      <h1 tabIndex={-1} ref={headingRef}>
        {title}
      </h1>
      <p>{text}</p>
      {characters.length > 0 && (
        <>
          <ul className="wall" aria-label="Characters you wrote">
            {characters.slice(0, SHOWN).map((c) => (
              <li key={c}>
                <CharacterBox char={c} />
              </li>
            ))}
          </ul>
          <p className="wall-caption">
            {more > 0 ? `And ${more} more you wrote this session` : "The characters you wrote this session"}
          </p>
        </>
      )}
      <div className="stacked-actions">{children}</div>
    </section>
  );
}
