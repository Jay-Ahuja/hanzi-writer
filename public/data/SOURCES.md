# Data sources and licences

Built by `npm run data:build` (scripts/build-data.mts). Stroke files in `/strokes/` are copied from the `hanzi-writer-data` package by `npm run data:strokes`.

| Data                                                  | Source                                                                                                                       | Licence                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| HSK 3.0 word lists (GF0025-2021), pinyin, traditional | [krmanik/HSK-3.0](https://github.com/krmanik/HSK-3.0), "New HSK (2021)/HSK List (Meaning)"                                   | CC BY-SA 4.0                                    |
| English glosses                                       | CC-CEDICT, via [drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary)                   | CC-CEDICT: CC BY-SA 4.0; repository: MIT        |
| Add-words dictionary (`cedict/<n>.json`)              | [CC-CEDICT](https://cc-cedict.org/wiki/), the full file from [MDBG](https://www.mdbg.net/chinese/dictionary?page=cc-cedict)  | CC BY-SA 4.0                                    |
| Character pinyin, meaning and radical                 | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt`                                                 | LGPL                                            |
| Recordings of words (`audio/`)                        | [audio-cmn](https://github.com/hugolpz/audio-cmn) (2015), `24k-abr/hsk`: Yue Tan, Chen Wang, Nicolas Vion, Hugo Pierre Lopez | CC BY-SA 4.0                                    |
| Stroke data                                           | Make Me a Hanzi, via [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)                                       | Arphic Public License (`/strokes/ARPHICPL.TXT`) |

Hand-checked corrections (wrong readings, missing English) are in `OVERRIDES` in scripts/lib/hskOverrides.ts. `hsk-7.json` holds levels 7–9, which the standard lists together. Words containing a character without stroke data are left out (traditional form only: `t` is null); patterns such as "…极了" are left out. The build prints the counts. `cedict/` holds the full CC-CEDICT, at most three senses per reading, split into 64 files by the code point of a word's first character (simplified and traditional); words whose characters lack stroke data in both scripts are left out.

`audio/` is built by `npm run data:audio` (scripts/build-audio.mts) from audio-cmn at a pinned commit. The recordings themselves are unchanged, joined into packs that `index.json` cuts them out of. Only words with one reading in the HSK lists and CC-CEDICT are included, so a recording can't play for a reading it doesn't say.
