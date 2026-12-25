import { useRef, useState } from "react";

interface Props<T extends string> {
  name: string;
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  /** What each option means, after its label. */
  hints: Record<T, string>;
  saved: T;
  /** An option was chosen, and is about to be saved. */
  onStart(): void;
  /** Resolves null once saved, or why not. */
  save(choice: T): Promise<string | null>;
  onSaved(label: string): void;
  onFailed(why: string): void;
}

/** One setting as radio buttons, saved as soon as an option is chosen. */
export function SettingRadios<T extends string>(props: Props<T>) {
  const { name, legend, options, labels, hints, saved, onStart, save, onSaved, onFailed } = props;
  // The option just chosen, shown checked while it saves; dropped (back to the saved one) after.
  const [choosing, setChoosing] = useState<T | null>(null);
  // The latest option chosen; an earlier save that finishes after it says nothing.
  const latestChoice = useRef<T | null>(null);

  async function choose(choice: T) {
    onStart();
    setChoosing(choice);
    latestChoice.current = choice;
    const failure = await save(choice);
    // A later choice is saving: leave it shown, and say nothing about this one.
    if (latestChoice.current !== choice) return;
    latestChoice.current = null;
    setChoosing(null);
    if (failure) onFailed(failure);
    else onSaved(labels[choice]);
  }

  return (
    <fieldset>
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o} className="radio">
          <input
            type="radio"
            name={name}
            value={o}
            checked={(choosing ?? saved) === o}
            onChange={() => void choose(o)}
          />
          <span>
            <strong>{labels[o]}</strong> <span>{hints[o]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
