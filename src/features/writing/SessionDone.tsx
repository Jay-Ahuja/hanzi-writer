import type { ReactNode, Ref } from "react";
import { Icon, type IconName } from "../../components/Icon.tsx";
import { Mascot } from "../../components/Mascot.tsx";

export interface DoneCard {
  label: string;
  value: string;
  icon: IconName;
  colour: "gold" | "blue" | "green";
}

const CONFETTI = 14;

/** The end of a session: the mascot celebrates, then the numbers pop in one after another. */
export function SessionDone({
  title,
  text,
  cards,
  headingRef,
  children,
}: {
  title: string;
  /** The same numbers as a sentence. */
  text: string;
  /** None when nothing was written: no celebration then. */
  cards: DoneCard[];
  headingRef?: Ref<HTMLHeadingElement>;
  /** The buttons. */
  children: ReactNode;
}) {
  const celebrate = cards.length > 0;
  return (
    <section className="done">
      <div className="done-stage">
        {celebrate && (
          <div className="confetti" aria-hidden="true">
            {Array.from({ length: CONFETTI }, (_, i) => (
              <i key={i} style={{ "--i": i } as React.CSSProperties} />
            ))}
          </div>
        )}
        <Mascot mood={celebrate ? "cheer" : "sleep"} />
      </div>
      <h1 tabIndex={-1} ref={headingRef}>
        {title}
      </h1>
      {celebrate && (
        <div className="done-cards" aria-hidden="true">
          {cards.map((c, i) => (
            <div
              key={c.label}
              className={`done-card done-${c.colour}`}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="done-label">{c.label}</span>
              <span className="done-value">
                <Icon name={c.icon} />
                {c.value}
              </span>
            </div>
          ))}
        </div>
      )}
      <p>{text}</p>
      <div className="stacked-actions">{children}</div>
    </section>
  );
}
