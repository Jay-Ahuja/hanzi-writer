/** Something that can be played, ready to start at once. */
export interface Sound {
  /** Play from the beginning; `onEnd` runs when it is over. Returns how to cut it off. */
  start(onEnd: () => void): () => void;
}

/** `failed`: a tap on the speaker button that couldn't be answered. Autoplay fails silently. */
export type SpeakerState = "idle" | "playing" | "failed";

/**
 * Says one word at a time (spec 02). Whatever is loading or playing gives way to the next `say` or
 * `stop`, so a recording that loads late never plays over another word (AC36).
 */
export function createSpeaker(device: {
  /** Load a word's sound by its `recordingKey`. */
  load(key: string): Promise<Sound>;
  /** Resolves once the device lets sound play; until a tap allows it, it may stay pending. */
  ready(): Promise<void>;
}) {
  // Bumped by every say and stop, never reset. Whatever finishes later (a load, the device allowing
  // sound, the end of a stopped sound) does nothing unless the count is still the one it began with.
  let generation = 0;
  // Set when a sound starts; cleared by the next say or stop, or when the sound ends.
  let cutOff: (() => void) | null = null;
  // The latest word asked for, kept so that saying it doesn't load it again. A failed load is dropped.
  let loaded: { key: string; sound: Promise<Sound> } | null = null;
  let state: SpeakerState = "idle";
  const subscribers = new Set<() => void>();

  function become(next: SpeakerState) {
    if (next === state) return;
    state = next;
    for (const notify of subscribers) notify();
  }

  function load(key: string): Promise<Sound> {
    if (loaded?.key === key) return loaded.sound;
    const mine = { key, sound: device.load(key) };
    loaded = mine;
    mine.sound.catch(() => {
      if (loaded === mine) loaded = null;
    });
    return mine.sound;
  }

  /** Cut off what is playing and drop what is loading; returns this turn's generation. */
  function interrupt(): number {
    cutOff?.();
    cutOff = null;
    return ++generation;
  }

  async function play(key: string, mine: number, tapped: boolean) {
    try {
      const sound = await load(key);
      await device.ready();
      if (mine !== generation) return;
      cutOff = sound.start(() => {
        if (mine !== generation) return;
        cutOff = null;
        become("idle");
      });
      become("playing");
    } catch {
      if (mine === generation) become(tapped ? "failed" : "idle");
    }
  }

  return {
    /** Load a word in the background, to say it without a wait. A failure shows up when it is said. */
    prepare(key: string): void {
      void load(key);
    },
    /** Say a word from its beginning. A tap shows as playing at once; autoplay only when it sounds. */
    say(key: string, { tapped = false } = {}): void {
      const mine = interrupt();
      become(tapped ? "playing" : "idle");
      void play(key, mine, tapped);
    },
    stop(): void {
      interrupt();
      become("idle");
    },
    state: (): SpeakerState => state,
    subscribe(notify: () => void): () => void {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
  };
}
