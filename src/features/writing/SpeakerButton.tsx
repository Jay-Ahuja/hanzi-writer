import { Icon } from "../../components/Icon.tsx";

/** Says the word on screen; its icon changes while the word is being said. */
export function SpeakerButton({ playing, onPlay }: { playing: boolean; onPlay(): void }) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Play the word"
      data-playing={playing}
      onClick={onPlay}
    >
      <Icon name={playing ? "speaking" : "speaker"} />
    </button>
  );
}
