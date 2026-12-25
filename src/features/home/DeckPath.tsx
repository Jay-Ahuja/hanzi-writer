import { Icon } from "../../components/Icon.tsx";
import { Mascot } from "../../components/Mascot.tsx";
import { deckPath, pathOffset } from "../../domain/path.ts";

interface Props {
  name: string;
  words: number;
  learned: number;
  /** Whether the deck has anything to study now. */
  ready: boolean;
  mascot: boolean;
  onStudy(): void;
}

const place = (index: number) => ({ "--wind": pathOffset(index) }) as React.CSSProperties;

/**
 * A deck's words as a winding path of round steps, five words each. Only the current step is a
 * control: it studies the deck. The others only show how far the learner is, which the banner
 * also says in words, so they are hidden from screen readers.
 */
export function DeckPath({ name, words, learned, ready, mascot, onStudy }: Props) {
  const { steps, end } = deckPath(words, learned);
  const current = steps.find((s) => s.kind === "current")!;
  return (
    <div className="path">
      {steps.map((s) =>
        s.kind === "current" ? (
          <div key={s.index} className={ready ? "path-step path-ready" : "path-step"} style={place(s.index)}>
            {ready && (
              <span className="path-start" aria-hidden="true">
                Start
              </span>
            )}
            <button
              type="button"
              className="disc"
              aria-label={`Study ${name}`}
              aria-disabled={!ready}
              onClick={() => ready && onStudy()}
            >
              <Icon name="star" />
            </button>
          </div>
        ) : (
          <div key={s.index} className="path-step" style={place(s.index)} aria-hidden="true">
            <span className={`disc disc-${s.kind}`}>
              <Icon name={s.kind === "done" ? "check" : "star"} />
            </span>
          </div>
        ),
      )}
      {end && (
        <div className="path-step" style={place(steps[steps.length - 1].index + 1)} aria-hidden="true">
          <span className={learned >= words && words > 0 ? "disc disc-won" : "disc disc-ahead"}>
            <Icon name="trophy" />
          </span>
        </div>
      )}
      {/* With nothing to study the mascot is asleep at the top of home instead. */}
      {mascot && ready && (
        <Mascot className={pathOffset(current.index) > 0 ? "path-mascot path-mascot-left" : "path-mascot"} />
      )}
    </div>
  );
}
