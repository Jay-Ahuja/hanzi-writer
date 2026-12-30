# 02 — Audio pronunciation

Status: approved · Created: 2026-12-25 · Spec owner: user
Written by /interview. /build, /parallel-plan and the reviewer read it. If something changes during building, update this spec and say so in the Decision log.

## Summary

The learner hears each word they study: once when a new word is introduced, and again on the result screen after writing it. A **recording** is used where there is one: a native speaker's, or, for most HSK words nobody has recorded, one made with a computer voice and checked (#32). The **device voice** says the rest. Audio was left out of version 1 (spec 01, non-goals and decision #16); it is the first gap to close against Skritter and Pleco.

## Goals and success signal

- Goal: connect each written word with its sound, without extra taps or slower sessions.
- We'll know it worked when: after two weeks of normal study, autoplay is still on and sessions don't feel slower (the learner's own judgement).

## Scope

**In this version**

- The word's audio on the result screen, playing by itself, with a speaker button to replay.
- The word's audio once at the start of a new word's intro, with a speaker button through the whole intro.
- Recordings from audio-cmn, and from a computer voice for HSK words it lacks (#32); the device voice for words without one.
- A setting that turns autoplay off.
- Recordings saved on the device when first needed; offline fallback to the device voice.

**Non-goals / later**

- Audio for each character in the breakdown, in weak-character practice, on session end or in deck word lists.
- Audio before writing in a review, in any prompt mode; listening or tone cards; audio as a prompt.
- Slow playback, a choice of voice, Taiwan pronunciation, recording yourself, example sentences.
- Downloading a deck's recordings ahead of time.

## Users and permissions

One learner, no login. No microphone or other permission is asked for.

## Core flows

### Flow 1: Hear a word on the result screen

1. The learner starts a session by tapping. That tap also unlocks sound for the session (iOS allows sound only after a tap).
2. While they write, the app fetches the word's recording in the background. Nothing plays and no speaker button shows in a review before the result screen, so the answer isn't given away.
3. The last character is accepted and the result screen appears. With autoplay on, the word is said once, straight away.
4. A speaker button beside the pinyin says it again; tapping while it plays starts it over. It never grades or continues.
5. Choosing a grade, or tapping to continue after a clean word, stops the sound at once.

Unhappy paths: no recording, or it isn't ready within 1.5 s → the device voice says the word. No Chinese device voice either → autoplay stays silent, and tapping the speaker shows "No audio for this word on this device". Audio never delays, blocks or changes writing, grading or saving.

### Flow 2: Meet a new word

1. The new word appears. With autoplay on, the whole word is said once as the first character's Watch step starts.
2. The speaker button stays beside the pinyin through watch, trace and write, for every character.
3. The sound is not repeated for later steps or characters. The result screen then says the word again (Flow 1).

Unhappy paths are Flow 1's. The recording starts loading only when the word appears, so its 1.5 s run from then (#25): on a slow connection a new word is first heard in the device voice, and its result screen plays the recording.

### Flow 3: Turn autoplay off

1. Settings → **Audio**: "Say words automatically", On (default) or Off, saved as soon as it's chosen.
2. With Off, nothing plays by itself; the speaker buttons still work.
3. A session reads the setting as it starts (#26). Settings can't be opened during a session, so a change always applies to the next one.

## Data

- **Settings** gains `autoplay: boolean`, default true. No schema version is needed: a missing field reads as the default, as `writingMode` does. Backups include it without a new format: a file without it imports as On, and an older app ignores it.
- **Recordings** are static files, not learner data, and are never in a backup. The build script takes audio-cmn's 24 kbit/s MP3s at a pinned commit and writes:
  - an index from `hanzi|pinyinKey(pinyin)` to a clip, for both scripts, so a clip can only play for the reading it belongs to;
  - the clips in packs, not one file each: the site already has about 9,700 files, and Cloudflare's free plan allows 20,000. A rebuild only adds packs: a clip already in a committed pack stays there (#19).
- Clips included: every audio-cmn word that is in an HSK list or CC-CEDICT, plus the single syllables that single-character words need.

**Which clip a card gets**, first match wins:

1. One character with one reading, or a longer word with one reading: the word's recording.
2. One character with several readings (276 in the HSK lists, e.g. 长 cháng / zhǎng), or an HSK character with one reading and no recording of its own (#33): the syllable recording that matches the card's pinyin and tone.
3. A longer word with several readings (62 recorded HSK words, e.g. 便宜), or a character whose syllable has no recording (的, 了, 句): its recording, only once a person has listened to it and noted its reading in a checked list (`scripts/data/checked-readings.json`, made with the page `npm run data:audio` writes to `.data-cache/listen.html`, #21).
4. An HSK word none of these gives a recording: the computer voice's, if one passed the checks for this reading (#32).
5. Otherwise: the device voice.

## Rules and edge cases

| Situation                                               | Expected behaviour                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Review with an English-only prompt                      | No sound and no speaker button until the result screen                                               |
| Traditional card                                        | Same recording as its simplified form with the same reading; mainland pronunciation                  |
| Card's reading differs from the recording's             | Never play that recording (a neutral-tone spelling of the same word is not a different reading, #16) |
| Next word is a new word                                 | The old sound stops, then the new word's plays                                                       |
| A new word appears again (Undo, then graded again)      | Its intro starts over and it is said again (#27)                                                     |
| A new word is skipped (its strokes didn't load)         | It is not said, or stops; the next word is said if it is new                                         |
| A new word appears while the app is in the background   | Not said, then or on coming back; the speaker button works                                           |
| A new word's pinyin is long                             | It moves left of centre to leave the button room; past about 280 px on a 375 px phone it wraps (#28) |
| Word graded Again comes back                            | Plays on its result screen as usual                                                                  |
| Undo returns to a result screen                         | No autoplay; the speaker button works                                                                |
| Editing English and note                                | Doesn't play or stop the sound                                                                       |
| Recording arrives after the learner moved on            | Dropped, never played over another word                                                              |
| Leaving the session, or the app going to the background | Sound stops and doesn't resume                                                                       |
| Several Chinese device voices                           | Prefer zh-CN, then zh-TW; never Cantonese (zh-HK)                                                    |
| Offline, recording not saved yet                        | Device voice                                                                                         |
| Recording file missing or damaged                       | Device voice; the session goes on                                                                    |

## States and UX

- **Speaker button**: beside the pinyin on the result screen and in the intro prompt, at least 44 px, labelled "Play the word" for screen readers. It must not make the prompt taller or the writing grid smaller.
- **Playing**: the icon changes while the word is being said; no animation with reduced motion.
- **Loading**: nothing shows for autoplay. A tap on the speaker responds at once by showing the playing icon.
- **No audio**: "No audio for this word on this device", in the status line, only after a tap.
- **Instant**: sound starts within 0.3 s of the result screen when the recording is ready.
- **Music**: what other apps play goes on while words are said (AC50).
- **Silent mode**: an iPhone's silent switch should silence the words; checked on a real device.

## Integrations and non-functional

- [audio-cmn](https://github.com/hugolpz/audio-cmn) (CC BY-SA 4.0; speakers Yue Tan and Chen Wang) is used only when building the data. The app contacts no other server. It is credited on About and in `public/data/SOURCES.md`.
- [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice) (Apache 2.0) makes the computer voice's recordings, also only when building the data, and is credited in the same places.
- The device voice is the browser's Web Speech API. Only voices are chosen; no text goes to a service of ours. Some browsers' voices work online only.
- Coverage: 81% of HSK 1–6 words (4,378 of 5,419) and 46% of levels 7–9 have a word recording. As built (milestone 2, with syllables and before any checked readings): 79% of HSK 1–6 (4,294) and 46% of levels 7–9 (2,587 of 5,615). With the computer voice (#32): 10,921 of 11,034, 99%. About 30 MB for HSK words, up to about 45 MB with the extra dictionary words and syllables.
- The clips are not precached. Packs are cached on first use and stay small enough to load while a word is being written (aim for under 100 KB each).
- No cost.

## Deploy and operations

- The packs are committed to the repository, as `public/data` is, so a deploy doesn't depend on another site. This adds about 54 MB (with the computer voice, #32) to a 7 MB repository, permanently.
- A rebuilt pack needs a new URL or cache name, or devices keep the old one.
- Merging deploys, with the user's approval.

## Acceptance criteria

Numbering continues from spec 01.

- [x] AC33: Finishing a word that has a recording plays that recording once on the result screen, with no tap. [e2e]
- [x] AC34: The speaker button on the result screen plays the word again, and tapping it doesn't grade or continue. [e2e]
- [x] AC35: In a review, nothing plays and no speaker button shows before the result screen, in every prompt mode. [e2e]
- [x] AC36: Grading, tapping to continue or leaving stops the sound; a recording that loads late is never played over another word. [unit + e2e]
- [x] AC37: A card gets a recording only for its own reading: 长 cháng and 长 zhǎng get different clips, a traditional card gets its simplified form's clip, and an unchecked ambiguous word gets none. [unit]
- [x] AC38: With no recording, a failed load, or one not ready in 1.5 s, the device voice says the word, using a Mandarin voice and never a Cantonese one. [unit + e2e]
- [x] AC39: With no recording and no Mandarin voice, autoplay is silent, the speaker button explains why, and the word can still be graded. [e2e]
- [x] AC40: A recording heard once plays again with the network off; one never fetched uses the device voice. [e2e]
- [x] AC41: A new word is said once when it appears, not again for later steps or characters, and its speaker button works in every step. [e2e]
- [x] AC42: With "Say words automatically" off, nothing plays by itself in the intro or on the result screen, and speaker buttons still work; the choice survives a reload. [e2e]
- [x] AC43: Autoplay is exported and imported; a backup without it imports as On. [unit]
- [x] AC44: About credits audio-cmn and its speakers, with its licence and links. [e2e]
- [x] AC45: The speaker button doesn't shrink the writing grid or push it off a 375×667 screen. [e2e]
- [x] AC51: 99% of HSK words have a recording. A person's always wins; the computer voice's play only for the reading they were checked for, by themselves on an iPhone or iPad too, and About credits the voice. [unit + e2e; how they sound: by the user]
- [ ] AC50: On an iPhone or iPad, words play mixed with what other apps are playing (Spotify, a podcast). The device voice, which would stop it, is used only when the learner taps the speaker button of a word whose recording isn't ready; by itself such a word waits for its recording or stays silent, and Settings says so. [unit + e2e; the music itself: on a real iPhone, by the user]

Checked by the user, not by a test: on the real iPad, a recording and the device voice both play without an extra tap, the device voice speaks Mandarin, and the clips in the checked list say the reading noted.

## Milestones

| #   | Step                                                                                                                                                                                                                              | Satisfies                    | Tests that prove it                                                                        | Depends on |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------ | ---------- |
| 1   | **Hear a recorded word on the result screen.** Build script (index and packs, unambiguous words), player, autoplay and speaker button on the result screen, stopping, About credit. Words without a recording show no button yet. | AC33, AC34, AC35, AC36, AC44 | unit: player, late loads; shipped-data check; e2e: result screen, stop, no early sound     | —          |
| 2   | **Every word has a voice.** Device voice fallback, syllables for characters with several readings, the checked list (a throwaway page where the user listens to the ambiguous clips), offline, no-voice message.                  | AC37, AC38, AC39, AC40       | unit: clip choice, voice choice; e2e with a fake device voice: fallback, no voice, offline | 1          |
| 3   | **New words and the setting.** Audio in the intro, "Say words automatically", backup.                                                                                                                                             | AC41, AC42, AC43, AC45       | unit: backup; e2e: intro, setting, small screen                                            | 2          |

After milestone 1 is live, try it on the iPad before building milestone 2: whether iOS lets a session's sound start by itself is the biggest unknown.

## Risks and assumptions

- **Unverified:** iOS keeps sound unlocked for a whole session after the starting tap, for recordings and for the device voice, in the installed app. If not, autoplay may work only for recordings, or need a tap.
- **Unverified:** the device voice on the owner's iPad speaks Mandarin. Some people report Cantonese when Siri is set to Cantonese; the app can't detect that.
- The recordings were made for the HSK 2000 lists. Claude can't hear them, so quality and readings rest on the user's listening and spot checks.
- Two recorded speakers plus the device voice means the voice changes between words.
- A device voice may misread a word with several readings that has no usable recording.
- The licence allows a free app with credit; share-alike applies to the clips.

## Decision log

<!-- prettier-ignore -->
| #   | Question | Decision | Decided by |
| --- | -------- | -------- | ---------- |
| 1 | Voice source | A native-speaker recording (audio-cmn) where there is one, the device's Chinese voice for the rest | user |
| 2 | Autoplay on the result screen | Yes, with a setting to turn it off, plus a speaker button to replay | user |
| 3 | Audio in the intro | The whole word once, as it first appears; a speaker button stays through the intro | user |
| 4 | Other places for audio | None in this version (no breakdown characters, weak-character practice or deck word lists) | user |
| 5 | Offline | A recording is saved the first time it's needed; a word not saved yet uses the device voice | user |
| 6 | Moving on while a word is playing | The sound stops and the next word appears at once | user |
| 7 | Success signal | Autoplay still on after two weeks, sessions not slower | user |
| 8 | One setting or two | One: it covers the intro and the result screen; on by default | Claude |
| 9 | Words with several readings | Characters use the syllable recording for their pinyin; ambiguous longer words use theirs only after the user has listened to it | Claude |
| 10 | Clip quality | 24 kbit/s (the samples the user heard), not 64 kbit/s, which is about 2.4 times larger | Claude |
| 11 | Where clips live | In packs committed to the repository: 20,000-file limit on the free host, and deploys that don't depend on GitHub's copy | Claude |
| 12 | Accent | Mainland for both scripts; zh-CN voice first | Claude |
| 13 | Undo | Returning to a result screen doesn't autoplay | Claude |
| 14 | Slow recording | Device voice after 1.5 s | Claude |
| 15 | Silent switch | Respected | Claude |
| 16 | One reading written two ways | 140 recorded HSK words differ between the HSK list and CC-CEDICT. Where they differ only by a neutral tone (小心 xiǎoxin / xiǎoxīn) it is one reading and both get the recording; where full tones differ (高涨), or the neutral tone makes another word (用人 yòngren / yòngrén; 20 such words, listed by Claude in `scripts/lib/recordings.ts`), the word counts as ambiguous. This relaxes "never play that recording" for spelling differences | user (2026-12-25; proposed by Claude while building milestone 1) |
| 17 | A recording that won't load, before the device voice exists | Autoplay is silent; after a tap the status line says "Couldn't play the word. Tap the speaker to try again." Milestone 2 replaces it with the device voice | Claude (building milestone 1) |
| 18 | A slow recording, before the device voice exists | It plays when it arrives, if the word is still on its result screen; the 1.5 s limit comes with milestone 2, and must cover waiting for the device to allow sound (`ready` in `speaker.ts`), or a tap could show the playing icon forever | Claude (building milestone 1) |
| 19 | Rebuilding the packs | A rebuild only adds: a clip already in a committed pack stays where it is, new clips go in new packs, and a pack no key uses any more is dropped. CC-CEDICT changes daily (on 2026-12-25 it gave 胜 a second reading, so its recording was dropped and the syllable took over); a full repack would rename every later pack and add up to 40 MB to the repository each time | Claude (building milestone 2) |
| 20 | Which characters get syllables | Every character the HSK lists and CC-CEDICT give several readings, whether or not audio-cmn recorded it, so a custom deck's character gets one too. Neutral-tone syllables are not used: audio-cmn has them only from a5 to bing5, up to four times as long as a syllable, and the user heard French in the one played for 吧 ba (2026-12-25); 吧 ba now waits for the checked list. `jv4` (probably jù) and the names starting with `_` are left out, as nobody has heard them | Claude (building milestone 2) |
| 21 | The checked list's page | `npm run data:audio` writes it to `.data-cache/listen.html`, next to the audio-cmn files it plays: tick each reading heard ("Heard" alone: none fits), Download, save as `scripts/data/checked-readings.json`, rebuild. It starts empty: 132 recordings (116 HSK words) use the device voice until then | Claude (building milestone 2) |
| 22 | No recording and no voice | The speaker button shows on every result screen; a tap with nothing to play says "No audio for this word on this device", replacing #17's message | Claude (building milestone 2, as #17 planned) |
| 23 | Which Mandarin voice | Mainland (zh-CN, zh-Hans-CN, cmn-CN), then Taiwan (zh-TW…); a bare "zh" or zh-SG is not used. Within one, a voice on the device (works offline), then the device's default, then the first listed. Waits up to 1 s for the browser to list its voices | Claude (building milestone 2) |
| 24 | Offline | The index of recordings is precached (it changes with the packs); packs are kept once fetched, with no limit (about 54 MB if every one were heard) | Claude (building milestone 2) |
| 25 | A new word's recording isn't loaded before it appears | It gets the same 1.5 s as on the result screen, counted from the moment the word appears; after that the device voice says it, and the result screen then plays the recording, so the voice can change within one word. Loading the next word's recording ahead would avoid it and was not built (see Open questions) | Claude (building milestone 3) |
| 26 | When a changed setting applies | From the next session: a session reads its settings once, as it starts, and Settings can't be opened while writing | Claude (building milestone 3) |
| 27 | A new word that appears a second time | Undo from a new word goes back to the result screen before it; grading that again brings the new word back from its Watch step, and it is said again, as any word that appears | Claude (building milestone 3) |
| 28 | Where the intro's speaker button goes | On the pinyin's line, to its right, with the pinyin kept centred as on the result screen. It takes no height (it overlaps the line's spacing). A long pinyin moves left of centre rather than wrap, so the button costs it 54 px of the 335 a 375 px phone gives it: the seven-character 中华人民共和国 (29 letters and spaces) still fits on one line there, and the longest HSK pinyin has 19 letters. A longer one, or the same on a 320 px phone, wraps a line earlier than it would without the button, which stays beside it | Claude (building milestone 3) |
| 29 | The setting's wording | A group "Audio" with **On** ("Say words automatically: a new word as it appears, and every word once you've written it") and **Off** ("Say a word only when you tap its speaker button"); saving says "Say words automatically: Off." | Claude (building milestone 3) |
| 30 | A word being said by a tap when autoplay is off | Finishing the word doesn't stop it: it plays on over the result screen, since it is the same word. "No audio for this word on this device" also stays until the word is graded | Claude (building milestone 3) |
| 31 | Music from other apps | Asked for on 2026-12-29: Spotify must keep playing. On iPhone and iPad this changes #5, #25 and AC38: autoplay never uses the device voice, since there it stops other apps' sound. So 1,125 of the 5,419 HSK 1–6 words (21%), and any word whose recording can't be fetched, are said only on a tap, which may stop the music. A recording that takes longer than 1.5 s to load plays when it arrives. Finishing a word leaves alone what a tap is saying (as #30). When the device won't play a loaded recording (after a call), the first tap says "No audio for this word on this device" and only the next one uses the device voice. Other devices are unchanged (AC50). Since #32 nearly every HSK word has a recording | user (music keeps playing); Claude (how) |
| 32 | HSK words nobody has recorded | A computer voice says them when the data is built (Qwen3-TTS 0.6B, speaker Vivian, Apache 2.0): 3,941 words, so 10,921 of 11,034 HSK words have a recording. The app plays them like any recording, with no mark that a computer says them. Nobody can hear thousands of clips, so each is the best of several takes that passed two checks: two speech recognisers hear the word's syllables, and the pitch of each syllable fits its tone, judged by a model learned from audio-cmn's recordings (told a wrong tone for a finished clip, it accepts it for 0.1% of first syllables, 7% of last ones and 12% of middle ones; its weak spot is a final third tone, which could be said as a second). 79 words never passed (句, 教学 and the particles 的, 了, 吗 among them), 15 have characters usually read another way, which the checks can't tell apart (所长), and 14 have a reading in the HSK list that CC-CEDICT contradicts (肚子 dǔzi: the check would have picked the take that says the mistake): all keep the device voice, as does any word added to `scripts/data/computer-rejected.json` after a person hears a bad clip. Kokoro and MeloTTS were tried first and dropped: Kokoro's third tones were nearly always wrong, though the recognisers heard its words right | user (make them, 2026-12-29); Claude (which voice, the checks) |
| 33 | An HSK character with one reading and no recording of its own | It gets its syllable's recording (村 cūn, 虎 hǔ; 95 characters), as proposed in milestone 2: a person's voice before a computer's | Claude (with #32) |

## Open questions

- From milestone 3 (#25), for the user: on a slow connection a new word is first said in the device voice and then by its recording on the result screen. Load the next word's recording while the current word is being graded, so a new word nearly always starts with its recording?
- From milestone 3 (#30), for the user: with autoplay off, "No audio for this word on this device" stays from a tap in the intro until the word is graded; with autoplay on, finishing the word clears it. Clear it on the result screen either way?
