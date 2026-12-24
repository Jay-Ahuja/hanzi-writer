import { test, expect } from "./fixtures.ts";
import type { BrowserContext, Page } from "@playwright/test";
import { writeCharacter } from "./strokes.ts";

// Milestone 8: a tab running an older version must reload before it can save (AC26, decision #71).

/** Another tab, running a later version of the app, upgrades the database. */
async function upgradeInAnotherTab(context: BrowserContext): Promise<Page> {
  const other = await context.newPage();
  await other.goto("/icon.svg"); // same origin, without this version of the app
  await other.evaluate(
    () =>
      new Promise<void>((done, failed) => {
        const open = indexedDB.open("hanzi-writer", 9990);
        open.onupgradeneeded = () => {};
        open.onsuccess = () => {
          open.result.close();
          done();
        };
        open.onerror = () => failed(open.error);
      }),
  );
  return other;
}

/** Reviews and strictness as stored, read without the app. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ reviews: number }>((done, failed) => {
        const open = indexedDB.open("hanzi-writer");
        open.onerror = () => failed(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction("reviewLogs").objectStore("reviewLogs").count();
          count.onsuccess = () => {
            open.result.close();
            done({ reviews: count.result });
          };
        };
      }),
  );

const notice = (page: Page) => page.getByRole("alert").filter({ hasText: "updated in another tab" });

test("when another tab upgrades the database, this one says so, can't save, and offers Reload (AC26)", async ({
  page,
  context,
  db,
}) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Study", exact: true }).click();
  const grid = page.getByTestId("writing-grid");
  await writeCharacter(page, grid, "老");
  await expect(notice(page)).toHaveCount(0);

  const other = await upgradeInAnotherTab(context);
  await page.bringToFront();
  await expect(notice(page)).toContainText(
    "Hanzi Writer was updated in another tab. Reload to keep going; nothing is saved until you do.",
  );

  // The word on screen can be finished, but its grade isn't saved.
  await writeCharacter(page, grid, "师");
  await page.getByRole("button", { name: "Good" }).click();
  await expect(page.getByText(/^Couldn't save your review of 老师/)).toBeVisible();
  expect(await stored(other)).toEqual({ reviews: 5 }); // the seed's

  // Reload really reloads. This build is still the older version, so it says so again, from the
  // version of the database it opens, rather than saving in the old shape.
  await page.evaluate(() => document.body.setAttribute("data-before-reload", ""));
  await notice(page).getByRole("button", { name: "Reload" }).click();
  await expect(page.locator("body[data-before-reload]")).toHaveCount(0);
  await expect(notice(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toHaveCount(0);
});
