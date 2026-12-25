import type { RecordingIndex } from "../domain/recording.ts";

const URL_BASE = `${import.meta.env.BASE_URL}data/audio/`;

async function fetchOk(name: string): Promise<Response> {
  const res = await fetch(URL_BASE + name);
  if (!res.ok) throw new Error(`Recordings: HTTP ${res.status} for ${name}`);
  return res;
}

let index: Promise<RecordingIndex> | undefined;

/** Fetch the index once per page; a failed load is tried again on the next call. */
function loadIndex(): Promise<RecordingIndex> {
  index ??= (async () => (await (await fetchOk("index.json")).json()) as RecordingIndex)().catch(
    (e: unknown) => {
      index = undefined;
      throw e;
    },
  );
  return index;
}

/** Whether there is a recording for a `recordingKey`. Rejects when the index can't be fetched. */
export async function hasRecording(key: string): Promise<boolean> {
  return key in (await loadIndex()).clips;
}

/** The MP3 of the recording for a `recordingKey`. Rejects without one, or when it can't be fetched whole. */
export async function loadRecording(key: string): Promise<ArrayBuffer> {
  const { packs, clips } = await loadIndex();
  const clip = clips[key];
  if (!clip) throw new Error(`No recording for ${key}`);
  const [pack, start, length] = clip;
  const bytes = await (await fetchOk(packs[pack])).arrayBuffer();
  if (bytes.byteLength < start + length) throw new Error(`Recordings: ${packs[pack]} is too short`);
  return bytes.slice(start, start + length);
}
