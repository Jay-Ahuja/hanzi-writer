import { useId } from "react";
import { rejectionMessage, type DraftError, type WordDraft } from "../../domain/paste.ts";
import type { PasteDrafts } from "./usePasteDrafts.ts";

/** Paste words, look them up, then pick readings and edit English and notes before saving. */
export function WordPaste({ paste }: { paste: PasteDrafts }) {
  const id = useId();
  const listError = paste.errors.find((e) => e.field === "words");
  return (
    <div className="word-paste">
      <label className="field">
        Words, one per line
        <textarea
          rows={6}
          value={paste.text}
          lang="zh"
          onChange={(e) => paste.setText(e.target.value)}
          aria-invalid={listError ? true : undefined}
          aria-describedby={listError ? `${id}-words` : undefined}
        />
      </label>
      <div className="study-row">
        <button type="button" aria-disabled={paste.looking} onClick={() => void paste.lookUp()}>
          {paste.looking ? "Looking up…" : "Look up"}
        </button>
      </div>
      {paste.lookupError && (
        <p role="alert" className="notice notice-error">
          {paste.lookupError}
        </p>
      )}
      {listError && (
        <p id={`${id}-words`} className="field-error">
          {listError.message}
        </p>
      )}

      {paste.drafts.length > 0 && (
        <section aria-label="Words to add" className="drafts">
          {paste.drafts.map((d, w) => (
            <Draft key={d.hanzi} draft={d} index={w} paste={paste} idPrefix={`${id}-${w}`} />
          ))}
        </section>
      )}

      {paste.rejected.length > 0 && (
        <section aria-label="Can't add" className="rejected">
          <h3>Can't add</h3>
          <ul>
            {paste.rejected.map((r, i) => (
              <li key={i}>
                <span lang="zh">{r.line}</span>: {rejectionMessage(r)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function fieldError(
  errors: readonly DraftError[],
  word: number,
  reading: number,
  field: "pinyin" | "english",
) {
  return errors.find((e) => "reading" in e && e.word === word && e.reading === reading && e.field === field);
}

function Draft({
  draft,
  index,
  paste,
  idPrefix,
}: {
  draft: WordDraft;
  index: number;
  paste: PasteDrafts;
  idPrefix: string;
}) {
  const pickError = paste.errors.find((e) => e.field === "reading" && "word" in e && e.word === index);
  const several = !draft.manual && draft.readings.length > 1;
  const legendId = `${idPrefix}-legend`;
  return (
    <fieldset className="draft" aria-labelledby={legendId}>
      <legend id={legendId} lang="zh" className="draft-hanzi">
        {draft.hanzi}
      </legend>
      {several && <p className="draft-hint">Pick one or more readings.</p>}
      {draft.manual && (
        <p className="draft-hint">
          Not in the dictionary: type pinyin and English, or leave pinyin blank to skip it.
        </p>
      )}
      {pickError && (
        <p id={`${idPrefix}-pick`} className="field-error">
          {pickError.message}
        </p>
      )}
      {draft.readings.map((r, i) => {
        const name = draft.manual ? draft.hanzi : `${draft.hanzi} ${r.pinyin}`;
        const pinyinError = fieldError(paste.errors, index, i, "pinyin");
        const englishError = fieldError(paste.errors, index, i, "english");
        const edit = (change: Parameters<PasteDrafts["editReading"]>[2]) =>
          paste.editReading(index, i, change);
        const rid = `${idPrefix}-${i}`;
        return (
          <div key={i} className="reading">
            {draft.manual ? (
              <label className="field">
                Pinyin <span className="visually-hidden">for {name}</span>
                <input
                  value={r.pinyin}
                  onChange={(e) => edit({ pinyin: e.target.value })}
                  aria-invalid={pinyinError ? true : undefined}
                  aria-describedby={pinyinError ? `${rid}-pinyin` : undefined}
                  placeholder="Tone marks or numbers (ma1)"
                />
              </label>
            ) : (
              <label className="reading-pick">
                <input
                  type="checkbox"
                  checked={r.chosen}
                  onChange={(e) => edit({ chosen: e.target.checked })}
                  aria-invalid={pickError ? true : undefined}
                  aria-describedby={pickError ? `${idPrefix}-pick` : undefined}
                />
                <span className="visually-hidden">Add {draft.hanzi} </span>
                <span className="reading-pinyin">{r.pinyin}</span>
              </label>
            )}
            {pinyinError && (
              <p id={`${rid}-pinyin`} className="field-error">
                {pinyinError.message}
              </p>
            )}
            <label className="field">
              English <span className="visually-hidden">for {name}</span>
              <input
                value={r.english}
                onChange={(e) => edit({ english: e.target.value })}
                aria-invalid={englishError ? true : undefined}
                aria-describedby={englishError ? `${rid}-english` : undefined}
              />
            </label>
            {englishError && (
              <p id={`${rid}-english`} className="field-error">
                {englishError.message}
              </p>
            )}
            <label className="field">
              Note <span className="visually-hidden">for {name}</span>
              <input value={r.contextNote} onChange={(e) => edit({ contextNote: e.target.value })} />
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
