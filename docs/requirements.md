# Requirements

Status: from docs/specs/01-handwriting-srs.md (approved 2026-12-10) and docs/specs/02-audio.md (approved 2026-12-25, AC33–AC45 and AC50). The specs hold the detail.

## Goals

- Daily handwriting practice for one learner: write words by hand (freehand, or stroke by stroke) from an English/pinyin prompt, graded automatically, scheduled with FSRS.
- Success: used most days for 3 weeks; a 50-word session under 10 minutes; under 1 in 20 grades overridden.
- Hear each studied word, without extra taps or slower sessions (spec 02).

## Non-goals

- Accounts, cloud sync, audio beyond spec 02 (the result screen and new-word intro), non-writing card types, HSK 2.0, rich stats, native apps, multiple users.

## Acceptance criteria

- [x] AC1: Given a due card for 老师, drawing the correct strokes of 老 then 师 completes the word, with each completed character shown in its slot. [e2e]
- [x] AC2: A wrong stroke is rejected, not kept on the grid, and counted as a mistake for that character. [e2e]
- [x] AC3: After 3 mistakes on the same stroke, that stroke's outline is shown as a hint. [e2e]
- [x] AC4: Proposed grade: no mistakes and no hints → Good; mistakes, no hints → Hard; any hint or reveal → Again; the worst character decides. [unit]
- [x] AC5: A clean word shows a brief result with Good and continues on tap; a word with mistakes shows four grade buttons with the proposed one highlighted, and tapping another saves that grade with overridden=true. [e2e]
- [x] AC6: Grading a card updates its FSRS state via ts-fsrs and writes a ReviewLog; reloading the page keeps the new due date. [unit + e2e]
- [x] AC7: Undo restores the previous FSRS state and removes the log entry. [unit]
- [x] AC8: Cards graded Again reappear later in the same session. [unit]
- [x] AC9: Study day: at 23:00 a card due at 03:00 the next morning counts as due today; at 02:00 the new-per-day count still belongs to the previous day; at 04:00 it resets. [unit]
- [x] AC10: Study shows due reviews before new words; new words per deck never exceed that deck's newPerDay for the study day, counting shared cards once, unless the learner asks for more (AC55). [unit]
- [x] AC11: A new word plays the animation, then a trace step, then a from-memory step; only the from-memory step produces a grade. [e2e]
- [x] AC12: Prompt mode per deck: english+pinyin shows both, english shows English with its context note only, pinyin shows pinyin only. [e2e]
- [x] AC13: Activating HSK 1 (simplified) creates the deck with its words; home shows its new count. [e2e]
- [x] AC14: Pasting words into a new custom deck auto-fills pinyin and English from CC-CEDICT; a multi-reading word asks for a reading; a word with a character lacking stroke data and a Latin line are rejected with reasons. [e2e]
- [x] AC15: A word already in another deck is linked, not duplicated, and keeps its progress. [unit]
- [x] AC16: Deleting a custom deck removes only cards not in any other deck, with their logs; HSK decks cannot be deleted. [unit]
- [x] AC17: Export then import on an empty database restores identical decks, cards, logs and settings; an invalid file is rejected with nothing changed. [unit + e2e]
- [x] AC18: The result screen shows tone-coloured pinyin, a replay control per character, and each character's meaning, pinyin and radical. [e2e]
- [x] AC19: The app works offline after first load: with the network off, a review session on an HSK deck completes. [e2e]
- [x] AC20: The strictness setting changes the stroke-matching tolerance passed to Hanzi Writer. [unit]
- [x] AC21: Simplified and traditional decks of the same HSK level create separate cards and expect the matching script's strokes. [e2e]
- [x] AC22: The weak-characters list ranks characters by mistakes + hints in the last 30 days; practising them doesn't change any card's FSRS state. [unit + e2e]
- [x] AC23: Stats show reviews today, streak, words learned per deck, 7-day forecast and override rate, computed from ReviewLogs. [unit]
- [x] AC24: Light and dark themes follow the system setting. [e2e]
- [x] AC25 (milestone 6; HSK notes from Claude chats, decision #62): HSK words have context notes, and editing a card's English or note persists and appears in its next prompt. [unit + e2e]
- [x] AC26: When another tab upgrades the database, a tab running the older version can't save until it reloads, and says so. [e2e]
- [x] AC27: An About screen, opened from Settings, lists the data sources and their licences with links. [e2e]
- [x] AC28: In freehand mode nothing is judged until Check; the right character, in any stroke order, then fills its slot, and a word with no mistakes proposes Good. [unit + e2e]
- [x] AC29: Ink that is another character is refused: it stays on the grid, counts one mistake, and can't be checked again until it changes. [unit + e2e]
- [x] AC30: "I wrote it right" accepts refused ink and takes back the mistake it counted. [e2e]
- [x] AC31: In freehand mode Reveal plays the strokes, then a blank grid follows, and the word proposes Again. [e2e]
- [x] AC32: The writing mode setting is saved, exported and imported, and applies to Study and practice; freehand is the default. [unit + e2e]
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
- [x] AC46: In freehand mode a character with one stroke too many is refused, and so is one with a stroke missing, written on its side, or, in steady writing, with a stroke clearly out of place (rates on real writing: #86). Strokes joined without lifting the pen are accepted, except on Strict. [unit; missing and extra also e2e]
- [x] AC47: While a new word's stroke order plays, a tap on the grid or **Tap to skip** goes straight to the trace step; the trace itself is not skipped. [e2e]
- [x] AC48: On the result screen every character is drawn large in the colour of how it went, the proposed grade has the word's colour, and up to three characters are all in view above the grades at 375×667, 390×844, 820×1180 and 1280×720; with English or meanings too long for that, the page scrolls. [unit + e2e]
- [x] AC49: Each grade button shows when the word comes back ("today", "36 days", "1.3 years"), and grading it schedules the word for then. [unit + e2e]
- [x] AC56: Learned words can be practised at any time: a session's words at its end, the last 20 reviewed from home (once the day is done) or from their deck. Practice shows how each word went and changes no schedule, review or count. [unit + e2e]
- [x] AC55: With the day's new words done, the end of a session, home and the deck's cover offer the next set of new words (up to 10), past the deck's limit. They are asked for each time: the limit still sets what Study brings by itself, tomorrow's words too, and words left unlearned stay new. [unit + e2e]
- [x] AC54: The traditional decks have every HSK word, in its own characters (回憶, not 迴憶), and 干 gàn and 长 zhǎng say their main meaning ("to do", "to grow"). Decks added before are put right the next time the app opens, and older backups when imported; edited text and the characters of a card already written stay (details: spec 01 #94). [unit]
- [x] AC53: The HSK decks teach a character's second reading where the HSK list has it as a separate word (长 cháng and zhǎng, 还 huán, 行 háng: 60 words). A deck added before gets them as new words the next time the app opens, and an older backup when it is imported; the cards it had keep their progress (details: spec 01 #93). [unit + e2e]
- [x] AC52: No HSK word has a reading the HSK website and CC-CEDICT both contradict (apart from a light tone that is only a habit of speech), or the reading or English of another word where the list means this one (95 words corrected). A deck added before a correction shows it the next time the app opens, and an older backup when it is imported, with progress and edited text kept (details: spec 01 #92). [unit + e2e]
- [x] AC51: 99% of HSK words have a recording; those nobody has recorded are said by a checked computer voice, only for the reading they were checked for, and About credits it. [unit + e2e; how they sound: by the user]
- [ ] AC50: On an iPhone or iPad, words play mixed with what other apps are playing (Spotify, a podcast). The device voice, which would stop it, is used only when the learner taps the speaker button of a word whose recording isn't ready; by itself such a word waits for its recording or stays silent, and Settings says so. [unit + e2e; the music itself: on a real iPhone, by the user]
