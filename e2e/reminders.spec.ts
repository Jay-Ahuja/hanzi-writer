import { test, expect, expectToday, goHome } from "./fixtures.ts";
import type { Page } from "@playwright/test";

// Milestone 7: home's reminders against storage eviction (spec Rules: "Storage eviction").

const installReminder = (page: Page) => page.getByText(/^Add Hanzi Writer to your home screen/);
const exportReminder = (page: Page) => page.getByRole("region", { name: "Backup reminder" });

test("with progress and no backup, home reminds to back up; after an export it doesn't", async ({
  page,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await expect(exportReminder(page)).toContainText("You haven't backed up your progress yet.");

  await exportReminder(page).getByRole("button", { name: "Back up now" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  await download;
  await goHome(page);
  await expectToday(page, 5, 0);
  await expect(exportReminder(page)).toHaveCount(0);
});

test("a backup more than 7 days old brings the reminder back", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  await download;
  await goHome(page);
  await expectToday(page, 5, 0);
  await expect(exportReminder(page)).toHaveCount(0);

  await page.clock.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
  await page.reload();
  await expect(exportReminder(page)).toContainText("Your last backup is over a week old.");
});

test("no backup reminder before anything is learned", async ({ page, db }) => {
  await db.seed(); // five new words, no reviews
  await page.goto("/");
  await expectToday(page, 0, 5);
  await expect(exportReminder(page)).toHaveCount(0);
});

test("in a browser tab home reminds to install the app; installed (standalone) it doesn't", async ({
  page,
  db,
}) => {
  await db.seed();
  await page.goto("/");
  await expectToday(page, 0, 5);
  await expect(installReminder(page)).toBeVisible();

  // Running from the home screen: the display-mode media query matches standalone.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q === "(display-mode: standalone)"
        ? ({ ...real(q), matches: true, media: q } as MediaQueryList)
        : real(q);
  });
  await page.reload();
  await expectToday(page, 0, 5);
  await expect(installReminder(page)).toHaveCount(0);
});

test("a first run, with no decks, shows neither reminder", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
  await expect(installReminder(page)).toHaveCount(0);
  await expect(exportReminder(page)).toHaveCount(0);
});
