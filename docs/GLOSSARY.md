# Glossary

One meaning per term. Code, UI copy, tests and docs all use these words. The grilling skill (via /interview and /bootstrap-project) adds terms as they settle; /build and the reviewer keep names in line with them.

| Term            | Means                                                                                                                                            | Not to be confused with / avoid      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Card            | One word in one script with one reading (key: script + hanzi + pinyin, ignoring spacing, case, apostrophes and hyphens); the unit FSRS schedules | "flashcard", "note", "item"          |
| Word            | The hanzi of a card, one or more characters                                                                                                      | "term", "vocab"                      |
| Character       | One hanzi within a word, written on its own grid                                                                                                 | "glyph", "char" in UI copy           |
| Stroke          | One pen-down-to-pen-up line; in stroke-by-stroke mode, checked against the target as soon as it ends                                             | —                                    |
| Mistake         | A stroke the app rejected or, in freehand mode, a Check that refused the ink; counted per character                                              | "error", "miss" in UI copy           |
| Hint            | The outline of the next stroke, shown on request or after 3 mistakes on one stroke (stroke-by-stroke mode only)                                  | —                                    |
| Reveal          | Animating the whole current character, then tracing it to continue (stroke by stroke) or writing it on a blank grid (freehand)                   | "show answer"                        |
| Writing mode    | How characters are written from memory: freehand (the default) or stroke by stroke (a setting)                                                   | "Prompt mode"                        |
| Freehand        | Writing a whole character on a blank grid, in any stroke order, judged only on Check                                                             | "free-write", "OCR"                  |
| Ink             | The strokes the learner has drawn on a freehand grid, exactly as drawn                                                                           | —                                    |
| Check           | The button that asks whether the ink is the character                                                                                            | "Submit"                             |
| Refused         | Ink that Check did not take as the character                                                                                                     | "wrong" (the app can be mistaken)    |
| Prompt          | What the learner sees before writing: English (with context note) and/or pinyin, per deck's prompt mode                                          | "question", "front"                  |
| Prompt mode     | A deck's choice of english+pinyin, english or pinyin                                                                                             | —                                    |
| Context note    | Short English text that tells similar-meaning words apart, e.g. "(learned skill)"                                                                | "hint" (that's a stroke outline)     |
| Deck            | A named collection of cards with a script, prompt mode and new-per-day limit; HSK or custom                                                      | "list", "set"                        |
| Custom deck     | A deck the learner makes from pasted words; can be edited and deleted (HSK decks only turned off)                                                | "my list", "user deck"               |
| Reading         | One pronunciation of a word with its English (from CC-CEDICT, or typed); each reading chosen becomes its own card                                | "sense", "definition"                |
| Cover           | A deck or HSK level drawn as a book with one large character; pressing it studies the deck, or adds the level                                    | "tile", "card" (a card is a word)    |
| HSK library     | Home's shelf of the HSK levels with no deck yet, in one script (first run: "Or pick a level")                                                    | "catalogue", "store"                 |
| Active deck     | A deck included in Study and due counts; in UI copy, a deck that is "turned on" (inactive: "turned off")                                         | "enabled", "archived"                |
| Grade           | Again, Hard, Good or Easy, saved for a review                                                                                                    | "score", "rating"                    |
| Proposed grade  | The grade the app suggests from mistakes and hints                                                                                               | —                                    |
| Override        | The learner choosing a grade other than the proposed one                                                                                         | —                                    |
| Result screen   | Shown after the last character of a word: the word, its written characters with replay and breakdown, grade buttons                              | "answer screen"                      |
| Learning step   | A short FSRS interval (minutes) for a new or lapsed card; such cards come back in the same session                                               | —                                    |
| Review          | One graded attempt at a card, stored as a ReviewLog                                                                                              | "attempt"                            |
| New word        | A card never introduced yet                                                                                                                      | —                                    |
| More words      | The next set of up to 10 new words, asked for once the day's are done; "Learn more" on a cover                                                   | "extra", "bonus" in UI copy          |
| Intro           | Watch → trace → write from memory, for a new word                                                                                                | "lesson"                             |
| Session         | One run of studying until nothing is due or the learner leaves                                                                                   | —                                    |
| Study day       | 04:00 to 04:00 local time; due counts and new-per-day use it                                                                                     | "day" alone in code                  |
| Weak character  | A character with mistakes or hints in the last 30 days                                                                                           | —                                    |
| Practice        | Writing weak characters, or learned words, again, ungraded; saves nothing                                                                        | "study", "review" (those are graded) |
| Streak          | Study days in a row with at least one review                                                                                                     | —                                    |
| Script          | Simplified or traditional                                                                                                                        | "variant"                            |
| Strictness      | How closely writing must match the character to be accepted: strict, normal or lenient (a setting)                                               | "tolerance", "difficulty" in UI      |
| Backup          | One file with all decks, cards, reviews, character stats and settings; exporting writes it, importing replaces all data with it                  | "sync", "save file"                  |
| Recording       | A clip of a word or syllable the app ships: a native speaker's, from audio-cmn, or the computer voice's                                          | "sound file", "audio" alone          |
| Computer voice  | The voice (Qwen3-TTS) that said, when the data was built, the HSK words nobody has recorded; its clips are recordings                            | "device voice", "AI voice"           |
| Device voice    | The device's own computer voice, used for a word without a recording                                                                             | "TTS", "robot voice" in UI copy      |
| Checked reading | The reading a person heard an ambiguous recording say, noted in `scripts/data/checked-readings.json`; only then may that recording play for it   | "verified"                           |
| Autoplay        | Saying a word without a tap; "Say words automatically" in Settings                                                                               | —                                    |
