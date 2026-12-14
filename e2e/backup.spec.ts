import fs from "node:fs";
import { test, expect } from "./fixtures.ts";
import type { Page } from "@playwright/test";

// Milestone 7: export and import a backup (spec Flow 5, AC17).

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
}

const importInput = (page: Page) => page.getByLabel("Import a backup");
const confirmImport = (page: Page) =>
  page.getByRole("group", { name: "Replace all your data with this backup?" });

/** Export from the settings screen; returns the downloaded file's name and text. */
async function exportBackup(page: Page): Promise<{ name: string; path: string; text: string }> {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  const d = await download;
  const path = await d.path();
  return { name: d.suggestedFilename(), path, text: fs.readFileSync(path, "utf8") };
}

const localDay = (page: Page) =>
  page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

test("export downloads a dated backup, and importing it into an empty app restores the same data (AC17)", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  const before = await db.dump();
  await openSettings(page);
  await expect(page.getByText("Never exported.")).toBeVisible();

  const file = await exportBackup(page);
  expect(file.name).toBe(`hanzi-writer-backup-${await localDay(page)}.json`);
  await expect(page.getByRole("status")).toHaveText(`Exported ${file.name}.`);
  await expect(page.getByText(/^Last exported: /)).toBeVisible();
  const json = JSON.parse(file.text);
  expect(json).toMatchObject({ app: "hanzi-writer", format: 1 });
  expect(json.cards).toHaveLength(5);
  expect(json.reviewLogs).toHaveLength(5);

  // A new, empty app.
  await db.reset();
  await page.reload();
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
  await openSettings(page);
  await importInput(page).setInputFiles(file.path);
  await expect(confirmImport(page)).toContainText("1 deck, 5 cards, 5 reviews");
  await expect(confirmImport(page).getByRole("button", { name: "Replace all data" })).toBeFocused();
  await confirmImport(page).getByRole("button", { name: "Replace all data" }).click();

  await expect(page.getByRole("heading", { name: "Hanzi Writer", level: 1 })).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Imported the backup: 1 deck, 5 cards.");
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  expect(await db.dump()).toEqual(before);
});

test("an invalid or newer-version file is rejected with a message and nothing changes", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  const before = await db.dump();
  await openSettings(page);

  await importInput(page).setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ nope"),
  });
  await expect(page.getByRole("alert")).toHaveText(
    "This file isn't a backup from Hanzi Writer. Nothing was changed.",
  );
  await expect(confirmImport(page)).toHaveCount(0);

  const newer = JSON.stringify({ app: "hanzi-writer", format: 99 });
  await importInput(page).setInputFiles({
    name: "new.json",
    mimeType: "application/json",
    buffer: Buffer.from(newer),
  });
  await expect(page.getByRole("alert")).toContainText("newer version of the app");
  await expect(confirmImport(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
  expect(await db.dump()).toEqual(before);
});

test("Escape or Cancel on the import confirm changes nothing and returns focus to the file picker", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  const file = await exportBackup(page);
  await db.seed(); // different data: five new words, no reviews
  const before = await db.dump();

  await importInput(page).setInputFiles(file.path);
  await expect(confirmImport(page).getByRole("button", { name: "Replace all data" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmImport(page)).toHaveCount(0);
  await expect(importInput(page)).toBeFocused();

  await importInput(page).setInputFiles(file.path);
  await confirmImport(page).getByRole("button", { name: "Cancel" }).click();
  await expect(confirmImport(page)).toHaveCount(0);
  await expect(importInput(page)).toBeFocused();
  expect(await db.dump()).toEqual(before);
});

test("an invalid file chosen after a valid one replaces its confirm: nothing to import", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  const file = await exportBackup(page);
  await importInput(page).setInputFiles(file.path);
  await expect(confirmImport(page)).toBeVisible();

  await importInput(page).setInputFiles({
    name: "x.json",
    mimeType: "application/json",
    buffer: Buffer.from("[]"),
  });
  await expect(page.getByRole("alert")).toContainText("isn't a backup");
  await expect(confirmImport(page)).toHaveCount(0);
});

test("an import that can't be saved keeps the confirm with a message, and confirming again imports", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  const file = await exportBackup(page);
  await db.seed(); // five new words
  await importInput(page).setInputFiles(file.path);
  const replace = confirmImport(page).getByRole("button", { name: "Replace all data" });

  await db.closeDb();
  await replace.click();
  await expect(page.getByRole("alert")).toContainText("Couldn't import the backup");
  await expect(page.getByRole("alert")).toContainText("Nothing was changed.");
  await expect(confirmImport(page)).toBeVisible();

  await db.openDb();
  await replace.click();
  await expect(page.getByRole("status")).toHaveText("Imported the backup: 1 deck, 5 cards.");
  await expect(page.getByText("5 due · 0 new", { exact: true })).toBeVisible();
});

test("an export that fails shows a message, and Export again downloads", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  await db.closeDb();
  await page.getByRole("button", { name: "Export backup" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't export");
  await expect(page.getByText("Never exported.")).toBeVisible();

  await db.openDb();
  const file = await exportBackup(page);
  expect(JSON.parse(file.text).cards).toHaveLength(5);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a file still being read when another is chosen is dropped: the confirm and the import are the newer file's", async ({
  page,
  db,
}) => {
  // Reading "slow.json" waits inside the page until the test lets it finish.
  await page.addInitScript(() => {
    const realText = File.prototype.text;
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    (window as unknown as { finishSlowRead: () => void }).finishSlowRead = () => open();
    File.prototype.text = async function (this: File) {
      if (this.name === "slow.json") await gate;
      return realText.call(this);
    };
  });
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  const file = await exportBackup(page);
  const withReviews = file.text;
  const json = JSON.parse(file.text);
  const withoutReviews = JSON.stringify({ ...json, reviewLogs: [] });

  await importInput(page).setInputFiles({
    name: "slow.json",
    mimeType: "application/json",
    buffer: Buffer.from(withReviews),
  });
  await importInput(page).setInputFiles({
    name: "fast.json",
    mimeType: "application/json",
    buffer: Buffer.from(withoutReviews),
  });
  await expect(confirmImport(page)).toContainText("1 deck, 5 cards, 0 reviews");

  await page.evaluate(() => (window as unknown as { finishSlowRead: () => void }).finishSlowRead());
  // A write after the slow read's result would have landed; one frame for React to show it.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
  await expect(confirmImport(page)).toContainText("1 deck, 5 cards, 0 reviews");

  await confirmImport(page).getByRole("button", { name: "Replace all data" }).click();
  await expect(page.getByRole("status")).toHaveText("Imported the backup: 1 deck, 5 cards.");
  expect((await db.dump()).reviewLogs).toEqual([]);
});
