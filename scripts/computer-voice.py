"""Say the HSK words no person has recorded (spec 02 #32), and keep only clips checked to be right.

  npm run data:audio                        lists the words in .data-cache/voice/words.json
  python3 -m venv .data-cache/voice/venv && .data-cache/voice/venv/bin/pip install -U pip
  .data-cache/voice/venv/bin/pip install -r scripts/computer-voice.txt
  .data-cache/voice/venv/bin/python scripts/computer-voice.py      (hours; stop and resume freely)
  npm run data:audio                        packs what was made

Needs a Mac with Apple silicon (the voice runs on MLX). Voice: Qwen3-TTS 0.6B, speaker Vivian (Apache 2.0).

The voice reads characters, not pinyin, and no two takes of a word are alike: one may slur a syllable
or miss a tone. Nobody can listen to thousands of clips, so each take is checked as the MP3 that would
ship:
- Sounds: two speech recognisers must both hear the word's syllables.
- Tones: recognisers forgive wrong tones, so the pitch of each syllable is compared with how the
  recorded speaker says that tone at that place in a word (learned here from audio-cmn's recordings).
A word gets several takes and keeps the best that passes. One that never passes, or whose reading these
checks can't tell from another (see `doubtful`), is left without a recording.

Words already said (scripts/data/computer-voiced.json) are skipped: only new ones cost time. To say one
again, take its key out of that list. A clip a person finds wrong goes in
scripts/data/computer-rejected.json: the word then keeps the device voice.
"""

import io
import json
import os
import pickle
import re
import tarfile
import time
import urllib.request
import warnings
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

VOICE = Path(".data-cache/voice").resolve()
CLIPS, TAKES, MODELS = VOICE / "clips", VOICE / "takes", VOICE / "models"
LOG = VOICE / "takes.jsonl"
VOICED = Path("scripts/data/computer-voiced.json").resolve()
AUDIO = Path("public/data/audio").resolve()

MODEL = "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit"
REVISION = "049ef77fe8816b536193c0c25f9a214d17921282"
SPEAKER = "vivian"
ASR = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
SENSE = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"
PARA = "sherpa-onnx-paraformer-zh-int8-2025-10-07"

ROUNDS = [4, 8, 8, 8]  # takes for every word, then for the words that have none that passes
BATCH = 32
LISTENERS = 5  # processes that check takes while the voice makes more
LEVEL = 0.19  # loudness of audio-cmn's recordings, measured as in mp3() (their median)
HANZI = r"[\u3400-\u9fff]"


# ---- A take as it would ship -------------------------------------------------------------------


def loudness(audio, rate):
    """One value for every 10 ms."""
    size = rate // 100
    n = len(audio) // size
    return np.sqrt((audio[: n * size].reshape(n, size) ** 2).mean(1))


def mp3(audio, rate) -> bytes:
    """As audio-cmn's: 24 kbit/s mono, as loud as its recordings, with a little silence around."""
    import lameenc

    ms = rate // 1000
    loud = loudness(audio, rate)
    heard = np.flatnonzero(loud > loud.max() * 10 ** (-45 / 20))
    audio = audio[max(0, heard[0] * 10 - 30) * ms : (heard[-1] * 10 + 60) * ms].astype(np.float64)
    audio[: 5 * ms] *= np.linspace(0, 1, 5 * ms)
    audio[-30 * ms :] *= np.linspace(1, 0, 30 * ms)
    level = np.sqrt((loud[loud > loud.max() * 0.1] ** 2).mean())
    audio = audio * min(LEVEL / level, 0.95 / np.abs(audio).max())
    audio = np.concatenate([np.zeros(50 * ms), audio, np.zeros(100 * ms)])
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(24)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    encoder.silence()
    return bytes(encoder.encode((audio * 32767).astype(np.int16).tobytes()) + encoder.flush())


# ---- Listening ---------------------------------------------------------------------------------


def recogniser(name: str) -> dict[str, str]:
    folder = MODELS / name
    if not folder.exists():
        print("Fetching", name, flush=True)
        packed = MODELS / f"{name}.tar.bz2"
        urllib.request.urlretrieve(f"{ASR}{name}.tar.bz2", packed)
        with tarfile.open(packed) as tar:
            tar.extractall(MODELS, filter="data")
        packed.unlink()
    return {"model": str(folder / "model.int8.onnx"), "tokens": str(folder / "tokens.txt")}


listeners = None


def listen(path: str) -> dict:
    """What both recognisers hear, when each character starts, and the pitch every 10 ms (0: none)."""
    import parselmouth
    import sherpa_onnx
    import soundfile as sf

    global listeners
    if listeners is None:
        sense, para = recogniser(SENSE), recogniser(PARA)
        listeners = [
            sherpa_onnx.OfflineRecognizer.from_sense_voice(
                model=sense["model"], tokens=sense["tokens"], language="zh", num_threads=1
            ),
            sherpa_onnx.OfflineRecognizer.from_paraformer(
                paraformer=para["model"], tokens=para["tokens"], num_threads=1
            ),
        ]
    audio, rate = sf.read(path, dtype="float32")
    audio = audio if audio.ndim == 1 else audio.mean(1)
    pitch = parselmouth.Sound(audio.astype(float), rate).to_pitch_ac(
        time_step=0.01, pitch_floor=65, pitch_ceiling=500
    )
    quiet = np.zeros(int(rate * 0.3), np.float32)
    padded = np.concatenate([quiet, audio / max(1e-6, np.abs(audio).max()) * 0.6, quiet])
    results = []
    for listener in listeners:
        stream = listener.create_stream()
        stream.accept_waveform(rate, padded)
        listener.decode_stream(stream)
        results.append(stream.result)
    starts = [round(t - 0.3, 2) for c, t in zip(results[0].tokens, results[0].timestamps) if re.match(HANZI, c)]
    return {
        "heard": ["".join(re.findall(HANZI, r.text)) for r in results],
        "starts": starts,
        "pitch": [round(float(f)) for f in pitch.selected_array["frequency"]],
        "seconds": round(len(audio) / rate, 2),
    }


# ---- Sounds ------------------------------------------------------------------------------------


def read(hanzi: str) -> str:
    from pypinyin import lazy_pinyin

    return "".join(lazy_pinyin(hanzi))


def own_characters(word: dict) -> str:
    """Without the 儿 of erhua, which a recogniser often leaves out."""
    return word["hanzi"].removesuffix("儿") if word["erhua"] else word["hanzi"]


def doubtful(word: dict) -> bool:
    """
    Whether its characters are more often read another way (泄露 xièlù, not xièlòu). A recogniser
    writes the same characters for both, so it can't say which one it heard.
    """
    return read(own_characters(word)) != "".join(word["syllables"])


def sounds_right(word: dict, take: dict) -> bool:
    own, sounds = own_characters(word), "".join(word["syllables"])
    heard = [h.removesuffix("儿") if word["erhua"] else h for h in take["heard"]]
    return all(h == own or read(h) == sounds for h in heard)


# ---- Tones -------------------------------------------------------------------------------------

POINTS = 8
PITCH = POINTS + 6


def semitones(pitch):
    return 12 * np.log2(np.maximum(pitch, 1) / 100)


def shapes(take: dict, count: int, middle: float, spread: float):
    """
    For each syllable its pitch at 8 points and the ends of its neighbours', in the speaker's own range
    (the first PITCH numbers), then how long it is, against the syllable before it and in seconds.
    """
    pitch, starts = np.array(take["pitch"], float), take["starts"][:count]
    voiced = np.flatnonzero(pitch > 0)
    if len(starts) != count or len(voiced) < 6:
        return None
    level = (semitones(pitch) - middle) / spread
    line = np.interp(np.arange(len(pitch)), voiced, level[voiced])
    first, last = voiced[0], voiced[-1] + 1
    # A recogniser marks a character a little after it starts.
    cuts = np.clip([first, *(int((t - 0.05) * 100) for t in starts[1:]), last], first, last)
    own, long = [], []
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 4:
            return None
        inside = voiced[(voiced >= a) & (voiced < b)]
        if len(inside) >= 4:
            a, b = inside[0], inside[-1] + 1
        long.append(b - a)
        own.append(line[np.linspace(a, b - 1, POINTS).round().astype(int)])
    none = np.zeros(3)
    return [
        np.concatenate(
            [
                p,
                own[i - 1][-3:] if i else none,
                own[i + 1][:3] if i + 1 < count else none,
                [np.log(long[i] / long[i - 1]) if i else 0, long[i] / 100],
            ]
        )
        for i, p in enumerate(own)
    ]


def place(i: int, count: int) -> str:
    return "only" if count == 1 else "first" if i == 0 else "last" if i == count - 1 else "middle"


def own_range(takes) -> tuple[float, float]:
    pitch = np.concatenate([np.array(t["pitch"], float) for t in takes])
    level = semitones(pitch[pitch > 0])
    return float(np.median(level)), float(level.std())


def by_place(pairs, middle: float, spread: float) -> dict:
    table = defaultdict(lambda: ([], []))
    for word, take in pairs:
        count = len(word["syllables"])
        for i, shape in enumerate(shapes(take, count, middle, spread) or []):
            table[place(i, count)][0].append(shape)
            table[place(i, count)][1].append(word["tones"][i])
    return {k: (np.array(x), np.array(y)) for k, (x, y) in table.items()}


class Tones:
    """How likely each syllable's pitch is to be the tone it should be, learned from a person's recordings."""

    def __init__(self, recorded: list[tuple[dict, dict]]) -> None:
        from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
        from sklearn.model_selection import cross_val_predict

        self.person = by_place(recorded, *own_range(t for _, t in recorded))
        self.models, self.light, self.least = {}, {}, {}
        for where, (x, y) in self.person.items():
            full = y != 5  # a neutral tone is no other tone's rival: a quick fourth looks like one
            model = LinearDiscriminantAnalysis(priors=np.ones(4) / 4)
            held_out = cross_val_predict(model, x[full, :PITCH], y[full], cv=5, method="predict_proba")
            self.models[where] = model.fit(x[full, :PITCH], y[full])
            if (y == 5).sum() > 20:  # how likely a syllable is to be light rather than any full tone
                self.light[where] = LinearDiscriminantAnalysis(priors=[0.5, 0.5]).fit(x, y == 5)
            for tone in (1, 2, 3, 4):
                p = held_out[y[full] == tone, tone - 1]
                right = (held_out[y[full] == tone].argmax(1) == tone - 1).mean()
                # 95% of the person's own syllables pass, within reason.
                self.least[where, tone] = float(np.clip(np.percentile(p, 5), 0.1, 0.5))
                print(f"  tone {tone}, {where}: {right:.0%} of {len(p)} recordings recognised", flush=True)

    def fit(self, takes: list[tuple[dict, dict]]) -> None:
        """
        The voice's own range, and where its pitch lies next to the person's: how far apart they are
        on average over the four tones, so that no tone gains by it.
        """
        self.range = own_range(t for _, t in takes)
        self.shift = {}
        for where, (x, y) in by_place(takes, *self.range).items():
            px, py = self.person[where]
            apart = [np.median(x[y == t], 0) - np.median(px[py == t], 0) for t in (1, 2, 3, 4) if (y == t).sum() >= 50]
            self.shift[where] = np.mean(apart, 0) if len(apart) == 4 and where != "only" else 0

    def score(self, word: dict, take: dict) -> float | None:
        """Higher is surer; None when a syllable isn't clearly enough in its tone."""
        count = len(word["syllables"])
        found = shapes(take, count, *self.range)
        if found is None:
            return None
        total = 0.0
        for i, (shape, tone) in enumerate(zip(found, word["tones"])):
            where = place(i, count)
            shape = shape - self.shift.get(where, 0)
            if tone == 5:  # better said lightly, but only some words must be
                if count == 1:  # a particle by itself (的, 吗): no recording to compare it with
                    return None
                p = self.light[where].predict_proba([shape])[0][1] if where in self.light else 0
                if word["light"] and p < 0.5:
                    return None
                total += 0.3 * np.log(max(p, 0.01))
                continue
            p = self.models[where].predict_proba([shape[:PITCH]])[0][tone - 1]
            if p < self.least[where, tone]:
                return None
            total += np.log(p)
        return float(total)


# ---- The work ----------------------------------------------------------------------------------


def key_file(key: str) -> str:
    return key.replace("|", "_")


def learn(pool) -> Tones:
    cached = VOICE / "recorded-heard.json"
    words = json.loads((VOICE / "recorded.json").read_text())
    heard = json.loads(cached.read_text()) if cached.exists() else {}
    new = sorted({w["file"] for w in words} - heard.keys())
    if new:
        print(f"Listening to {len(new)} recordings of a person", flush=True)
        heard.update(zip(new, pool.map(listen, new, chunksize=40)))
        cached.write_text(json.dumps(heard))
    return Tones([(w, heard[w["file"]]) for w in words if not w["erhua"]])


def shipped(words: list[dict], pool) -> list[tuple[dict, dict]]:
    """Clips of the voice the app already has, to learn its range from when few takes are at hand."""
    index = json.loads((AUDIO / "index.json").read_text())
    folder = VOICE / "shipped"
    folder.mkdir(exist_ok=True)
    chosen = words[:: -(-len(words) // 2000)]
    paths = []
    for word in chosen:
        pack, start, length = index["clips"][word["key"]]
        paths.append(folder / f"{key_file(word['key'])}.mp3")
        paths[-1].write_bytes((AUDIO / index["packs"][pack]).read_bytes()[start : start + length])
    print(f"Listening to {len(paths)} clips the app already has", flush=True)
    return list(zip(chosen, pool.map(listen, map(str, paths), chunksize=40)))


def main() -> None:
    warnings.filterwarnings("ignore")
    for folder in (CLIPS, TAKES, MODELS):
        folder.mkdir(parents=True, exist_ok=True)
    for name in (SENSE, PARA):
        recogniser(name)
    every = json.loads((VOICE / "words.json").read_text())
    voiced = set(json.loads(VOICED.read_text())) if VOICED.exists() else set()
    left_out = [w["hanzi"] for w in every if doubtful(w)]
    words = [w for w in every if not doubtful(w) and w["key"] not in voiced]
    said = [w for w in every if w["key"] in voiced]
    print(f"{len(words)} words to say. Left out, read two ways: {' '.join(left_out)}", flush=True)
    takes = defaultdict(list)
    if LOG.exists():
        for line in LOG.open():
            take = json.loads(line)
            takes[take["key"]].append(take)

    with ProcessPoolExecutor(LISTENERS) as pool:
        tones = learn(pool)
        voice = None
        wanted = 0
        todo = words
        for number, extra in enumerate(ROUNDS):
            wanted += extra
            jobs = [(w, n) for n in range(wanted) for w in todo if not any(t["n"] == n for t in takes[w["key"]])]
            if jobs and voice is None:
                voice = load_voice()
            print(f"Round {number + 1}: {len(todo)} words, {len(jobs)} takes", flush=True)
            began, waiting = time.time(), []
            with LOG.open("a") as log:

                def collect(limit: int) -> None:
                    while len(waiting) > limit:
                        key, n, result = waiting.pop(0)
                        take = {"key": key, "n": n, **result.result()}
                        takes[key].append(take)
                        print(json.dumps(take, ensure_ascii=False), file=log, flush=True)

                for i in range(0, len(jobs), BATCH):
                    batch = jobs[i : i + BATCH]
                    for (word, n), clip in zip(batch, say(voice, [w["hanzi"] for w, _ in batch], i + number)):
                        path = TAKES / f"{key_file(word['key'])}-{n}.mp3"
                        path.write_bytes(clip)
                        waiting.append((word["key"], n, pool.submit(listen, str(path))))
                    collect(BATCH * 4)
                    if i // BATCH % 20 == 0:
                        print(f"  {i} of {len(jobs)}, {time.time() - began:.0f} s", flush=True)
                collect(0)
            if number == 0:
                known = [(w, t) for w in every for t in takes[w["key"]] if t["n"] < wanted]
                if len(known) < 4000 and said:
                    known += shipped(said, pool)
                tones.fit([(w, t) for w, t in known if sounds_right(w, t)])
            todo = [w for w in words if choose(w, takes[w["key"]], tones) is None]
            print(f"  {len(words) - len(todo)} words have a take that passes", flush=True)

    for old in CLIPS.glob("*.mp3"):
        old.unlink()
    chosen = {}
    for word in words:
        best = choose(word, takes[word["key"]], tones)
        if best:
            name = key_file(word["key"])
            (CLIPS / f"{name}.mp3").write_bytes((TAKES / f"{name}-{best[1]['n']}.mp3").read_bytes())
            chosen[word["key"]] = {"n": best[1]["n"], "score": best[0]}
    (VOICE / "chosen.json").write_text(json.dumps(chosen, ensure_ascii=False))
    print(f"{len(chosen)} words said; none passed for: {' '.join(w['hanzi'] for w in todo)}", flush=True)


def choose(word: dict, takes: list[dict], tones: Tones) -> tuple[tuple, dict] | None:
    """The best take that passes: heard as the very characters first, then the surest tones."""
    best = None
    for take in takes:
        if not sounds_right(word, take) or take["seconds"] > 1 + 0.5 * len(word["syllables"]):
            continue
        tone = tones.score(word, take)
        if tone is None:
            continue
        score = (sum(own_characters(word) in h for h in take["heard"]), tone)
        if best is None or score > best[0]:
            best = (score, take)
    return best


def load_voice():
    from huggingface_hub import snapshot_download
    from mlx_audio.tts.utils import load_model

    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    return load_model(Path(snapshot_download(MODEL, revision=REVISION, local_dir=MODELS / "qwen3-tts")))


def say(voice, words: list[str], seed: int) -> list[bytes]:
    import mlx.core as mx

    mx.random.seed(seed)
    clips = [b""] * len(words)
    made = voice.batch_generate(
        [f"{w}。" for w in words],
        voices=[SPEAKER] * len(words),
        lang_code="chinese",
        temperature=0.6,
        max_tokens=60,
    )
    for take in made:
        clips[take.sequence_idx] = mp3(np.array(take.audio), take.sample_rate)
    return clips


if __name__ == "__main__":
    main()
