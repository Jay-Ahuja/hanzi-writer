/** Something that can be played, ready to start at once. */
export interface Sound {
  /** Play from the beginning; `onEnd` runs when it is over. Returns how to cut it off. */
  start(onEnd: () => void): () => void;
}

/**
 * `failed`: a tap on the speaker button found neither a recording nor a device voice. Autoplay fails
 * silently.
 */
export type SpeakerState = "idle" | "playing" | "failed";

/** How long a recording may take, loading and waiting for the device to allow sound (spec 02 #14, #18). */
export const RECORDING_PATIENCE_MS = 1500;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Says one word at a time (spec 02): its recording if it is ready within 1.5 s, else the device voice.
 * Whatever is loading or playing gives way to the next `say` or `stop`, so a recording or voice that
 * answers late never plays over another word (AC36).
 *
 * Where the device voice stops the music of other apps, only a tap may use it (AC50): autoplay then
 * waits for the recording however long it takes to load, and is silent for a word without one.
 */
export function createSpeaker(device: {
  /** Load a word's recording by its `recordingKey`; rejects when there is none. */
  load(key: string): Promise<Sound>;
  /** Resolves once the device lets sound play; until a tap allows it, it may stay pending. */
  ready(): Promise<void>;
  /** The word by its `recordingKey` in the device's Mandarin voice; undefined when it has none. */
  voice(key: string): Promise<Sound | undefined>;
  /** Whether using the device voice stops what other apps are playing. */
  voiceStopsMusic(): boolean;
  /** Let the device voice speak. Called while a tap is handled, and only when the voice may be needed. */
  unlockVoice(): void;
  /** Resolves after `ms`; a stand-in in tests. */
  wait?(ms: number): Promise<void>;
}) {
  const wait = device.wait ?? sleep;
  // Bumped by every say and stop, never reset. Whatever finishes later (a load, the device allowing
  // sound, the end of a stopped sound) does nothing unless the count is still the one it began with.
  let generation = 0;
  // Set when a sound starts; cleared by the next say or stop, or when the sound ends.
  let cutOff: (() => void) | null = null;
  // The latest word asked for, kept so that saying it doesn't load it again. A failed load is dropped.
  let loaded: { key: string; sound: Promise<Sound>; done: boolean } | null = null;
  let state: SpeakerState = "idle";
  // The word the latest `say` was about, if a tap asked for it.
  let tappedWord: string | null = null;
  // Whether a tap has unlocked the device voice, and whether the latest tap found a loaded recording
  // the device wouldn't play, so that the next one needs the voice.
  let unlocked = false;
  let blocked = false;
  const subscribers = new Set<() => void>();

  function become(next: SpeakerState) {
    if (next === state) return;
    state = next;
    for (const notify of subscribers) notify();
  }

  function load(key: string): Promise<Sound> {
    if (loaded?.key === key) return loaded.sound;
    const mine = { key, sound: device.load(key), done: false };
    loaded = mine;
    mine.sound.then(
      () => (mine.done = true),
      () => {
        if (loaded === mine) loaded = null;
      },
    );
    return mine.sound;
  }

  const isLoaded = (key: string) => loaded?.key === key && loaded.done;

  /** Cut off what is playing and drop what is loading; returns this turn's generation. */
  function interrupt(): number {
    cutOff?.();
    cutOff = null;
    return ++generation;
  }

  /**
   * The recording, once it can be heard; undefined when it fails or takes longer than the limit. With
   * `patient` loading may take any time, and the limit is for the device to allow sound.
   */
  async function recording(key: string, patient: boolean): Promise<Sound | undefined> {
    const loading = load(key);
    if (patient && !(await loading.catch(() => undefined))) return undefined;
    const ready = (async () => {
      const sound = await loading;
      await device.ready();
      return sound;
    })().catch(() => undefined);
    return Promise.race([ready, wait(RECORDING_PATIENCE_MS).then(() => undefined)]);
  }

  async function play(key: string, mine: number, tapped: boolean) {
    const stopsMusic = device.voiceStopsMusic();
    let sound = await recording(key, stopsMusic && !tapped);
    if (mine !== generation) return;
    if (sound) blocked = false;
    else if (tapped) blocked = isLoaded(key);
    if (!stopsMusic || (tapped && unlocked)) sound ??= await device.voice(key).catch(() => undefined);
    if (mine !== generation) return;
    try {
      if (!sound) throw new Error(`No audio for ${key}`);
      cutOff = sound.start(() => {
        if (mine !== generation) return;
        cutOff = null;
        become("idle");
      });
      become("playing");
    } catch {
      become(tapped ? "failed" : "idle");
    }
  }

  return {
    /** Load a word in the background, to say it without a wait. A failure shows up when it is said. */
    prepare(key: string): void {
      void load(key);
    },
    /** Say a word from its beginning. A tap shows as playing at once; autoplay only when it sounds. */
    say(key: string, { tapped = false } = {}): void {
      // Starting over by itself could cut off a voice that it may not bring back.
      if (!tapped && tappedWord === key && state === "playing" && device.voiceStopsMusic()) return;
      const mine = interrupt();
      tappedWord = tapped ? key : null;
      become(tapped ? "playing" : "idle");
      if (tapped && (blocked || !isLoaded(key))) {
        device.unlockVoice();
        unlocked = true;
      }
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
