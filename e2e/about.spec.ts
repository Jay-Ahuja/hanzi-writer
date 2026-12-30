import { test, expect } from "./fixtures.ts";

// The About screen (spec "Data sources"; AC27): the data's licences require credit in the app.

test("About, from Settings, credits every data source with its licence, and Back returns to it (AC27)", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "About" }).click();
  await expect(page.getByRole("heading", { name: "About", level: 1 })).toBeFocused();

  const sources = page.getByRole("list", { name: "Data sources" });
  for (const [source, sourceUrl, licence, licenceUrl] of [
    [
      "CC-CEDICT",
      "https://cc-cedict.org/wiki/",
      "CC BY-SA 4.0",
      /creativecommons\.org\/licenses\/by-sa\/4\.0/,
    ],
    [
      "HSK-3.0",
      "https://github.com/krmanik/HSK-3.0",
      "CC BY-SA 4.0",
      /creativecommons\.org\/licenses\/by-sa\/4\.0/,
    ],
    [
      "audio-cmn",
      "https://github.com/hugolpz/audio-cmn",
      "CC BY-SA 4.0",
      /creativecommons\.org\/licenses\/by-sa\/4\.0/,
    ],
    [
      "Qwen3-TTS",
      "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice",
      "Apache 2.0",
      "https://www.apache.org/licenses/LICENSE-2.0",
    ],
    ["complete-hsk-vocabulary", /drkameleon\/complete-hsk-vocabulary$/, "MIT", "/data/LICENSES.txt"],
    ["Make Me a Hanzi", "https://github.com/skishore/makemeahanzi", "LGPL", /gnu\.org\/licenses\/lgpl/],
    ["hanzi-writer-data", /chanind\/hanzi-writer-data$/, "Arphic Public License", "/strokes/ARPHICPL.TXT"],
  ] as const) {
    const row = sources.getByRole("listitem").filter({ has: page.getByRole("link", { name: source }) });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("link", { name: source })).toHaveAttribute("href", sourceUrl);
    await expect(row.getByRole("link", { name: licence })).toHaveAttribute("href", licenceUrl);
  }
  await expect(page.getByRole("link", { name: "Software licences" })).toHaveAttribute(
    "href",
    "/data/LICENSES.txt",
  );
  // audio-cmn asks for its citation, speakers included (AC44).
  await expect(
    sources.getByText(
      "Recordings of words and syllables, by Chen Wang, Yue Tan, Nicolas Vion and Hugo Pierre Lopez",
    ),
  ).toBeVisible();
  // CC BY-SA asks for a note of changes.
  await expect(page.getByText(/shortened and corrected/)).toBeVisible();

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "About" })).toBeFocused();
});
