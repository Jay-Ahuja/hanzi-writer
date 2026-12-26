// The throwaway page where a person hears the recordings whose reading can't be inferred (spec 02,
// rule 3), written by `npm run data:audio` to .data-cache/listen.html. Ticking what each one says and
// pressing Download gives a new scripts/data/checked-readings.json. No I/O here.
import type { CheckedReadings, ToCheck } from "./recordings.ts";

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.codePointAt(0)};`);

/**
 * One row per recording: the word, a player, and a box per reading. "Heard" marks a row as checked; it
 * ticks itself with a reading, and alone means none of them fits. Rows already in `checked` start ticked.
 */
export function listenPage(
  toCheck: readonly ToCheck[],
  checked: CheckedReadings,
  /** The recording's address from the page, e.g. "audio-cmn/24k-abr/hsk/cmn-%E7%9A%84.mp3". */
  src: (word: string) => string,
): string {
  const rows = [...toCheck]
    .sort((a, b) => Number(b.hsk) - Number(a.hsk))
    .map(({ word, readings, hsk }) => {
      const heard = checked[word];
      const boxes = readings
        .map(
          (r) =>
            `<label><input type="checkbox" name="reading" value="${escape(r)}"${heard?.includes(r) ? " checked" : ""}> ${escape(r)}</label>`,
        )
        .join(" ");
      return `<tr data-word="${escape(word)}">
  <th lang="zh-CN">${escape(word)}</th><td>${hsk ? "HSK" : ""}</td>
  <td><audio controls preload="none" src="${escape(src(word))}"></audio></td>
  <td>${boxes}</td>
  <td><label><input type="checkbox" name="heard"${heard ? " checked" : ""}> Heard</label></td>
</tr>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Which reading does each recording say?</title>
<style>
  body { font: 16px system-ui, sans-serif; margin: 1rem; }
  th { font-size: 1.6rem; font-weight: normal; text-align: left; }
  td, th { padding: 0.3rem 0.6rem; border-bottom: 1px solid #ddd; }
  label { margin-right: 0.8rem; white-space: nowrap; }
  #save { position: sticky; top: 0; padding: 0.6rem 0; background: white; }
</style>
<h1>Which reading does each recording say?</h1>
<p>Play each one and tick every reading you hear (two spellings of one sound: tick both). Tick only
"Heard" when none fits. Rows left alone keep no recording, so the device voice says them. Then press
Download and save the file as <code>scripts/data/checked-readings.json</code>, and run
<code>npm run data:audio</code>.</p>
<p id="save"><button type="button">Download checked-readings.json</button> <span></span></p>
<table>
${rows}
</table>
<script>
  const table = document.querySelector("table");
  table.addEventListener("change", (e) => {
    const row = e.target.closest("tr");
    if (e.target.name === "reading" && e.target.checked) row.querySelector("[name=heard]").checked = true;
    if (e.target.name === "heard" && !e.target.checked)
      for (const box of row.querySelectorAll("[name=reading]")) box.checked = false;
  });
  document.querySelector("#save button").addEventListener("click", () => {
    const checked = {};
    for (const row of table.rows) {
      if (!row.querySelector("[name=heard]").checked) continue;
      checked[row.dataset.word] = [...row.querySelectorAll("[name=reading]:checked")].map((b) => b.value);
    }
    const file = new Blob([JSON.stringify(checked, null, 2) + "\\n"], { type: "application/json" });
    const link = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(file),
      download: "checked-readings.json",
    });
    link.click();
    document.querySelector("#save span").textContent = Object.keys(checked).length + " checked";
  });
</script>
</html>
`;
}
