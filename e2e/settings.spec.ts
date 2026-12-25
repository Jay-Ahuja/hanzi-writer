import { test, expect } from "./fixtures.ts";
import { drawStroke, medians } from "./strokes.ts";
import type { Page } from "@playwright/test";

// Milestone 7: the settings screen and stroke strictness (spec Flow 4, AC20).

const grid = (page: Page) => page.getByTestId("writing-grid");

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
}

async function setStrictness(page: Page, label: "Strict" | "Normal" | "Lenient") {
  await page.getByRole("radio", { name: new RegExp(`^${label}`) }).check();
  await expect(page.getByRole("status")).toHaveText(`Strictness: ${label}.`);
}

test("strictness is saved, survives a reload, and Back returns focus to Settings", async ({ page, db }) => {
  await db.seed({ reviews: true });
  await page.goto("/");
  await openSettings(page);
  await expect(page.getByRole("radio", { name: /^Normal/ })).toBeChecked();
  await setStrictness(page, "Lenient");

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Settings" })).toBeFocused();

  await page.reload();
  await openSettings(page);
  await expect(page.getByRole("radio", { name: /^Lenient/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Normal/ })).not.toBeChecked();
});

/**
 * 老's first stroke, moved `dx` character units to the side: same shape, direction and length,
 * only off target. Hanzi Writer judges it, so strict and lenient are tried side by side.
 */
async function drawShiftedFirstStroke(page: Page, dx: number) {
  await expect(grid(page)).toHaveAttribute("data-char", "老");
  await expect(grid(page)).toHaveAttribute("data-ready", "true");
  const stroke = medians("老")[0].map(([x, y]) => [x + dx, y] as [number, number]);
  await drawStroke(page, grid(page), stroke);
}

test("a stroke slightly off target is a mistake on Strict and accepted on Lenient (AC20)", async ({
  page,
  db,
}) => {
  await db.seed({ writingMode: "strokes", reviews: true });
  await page.goto("/");

  await openSettings(page);
  await setStrictness(page, "Strict");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await drawShiftedFirstStroke(page, 200);
  await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "0");

  await page.getByRole("button", { name: "Leave session" }).click();
  await openSettings(page);
  await setStrictness(page, "Lenient");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await drawShiftedFirstStroke(page, 200);
  await expect(grid(page)).toHaveAttribute("data-strokes-done", "1");
  await expect(grid(page)).toHaveAttribute("data-mistakes", "0");
});

test("settings that can't be read show a message, and Try again loads them", async ({ page, db }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
  await db.closeDb();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't read your settings" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);

  await db.openDb();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("radio", { name: /^Normal/ })).toBeChecked();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a strictness that can't be saved goes back to the saved one with a message; choosing again saves", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await openSettings(page);
  await expect(page.getByRole("radio", { name: /^Normal/ })).toBeChecked();
  await db.closeDb();
  await page.getByRole("radio", { name: /^Strict/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save the strictness" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Normal/ })).toBeChecked();
  await expect(page.getByRole("status")).toHaveText("");

  await db.openDb();
  await setStrictness(page, "Strict");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await openSettings(page);
  await expect(page.getByRole("radio", { name: /^Strict/ })).toBeChecked();
});

test("choosing again while a strictness is saving keeps the newer choice shown and announced", async ({
  page,
  db,
}) => {
  await page.goto("/");
  await openSettings(page);
  await db.holdTable("settings"); // both saves wait behind it, in order
  await page.getByRole("radio", { name: /^Strict/ }).click();
  await page.getByRole("radio", { name: /^Lenient/ }).click();
  await expect(page.getByRole("radio", { name: /^Lenient/ })).toBeChecked();
  // Record every status text and checked radio while the two saves finish.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    const note = () => {
      const status = document.querySelector('[role="status"]')?.textContent ?? "";
      const checked = document.querySelector<HTMLInputElement>('input[name="strictness"]:checked')?.value;
      seen.push(`${status}|${checked}`);
    };
    new MutationObserver(note).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  });

  await db.releaseTable();
  await expect(page.getByRole("status")).toHaveText("Strictness: Lenient.");
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.filter((s) => s.includes(": Strict") || s.endsWith("|strict"))).toEqual([]);
  await expect(page.getByRole("radio", { name: /^Lenient/ })).toBeChecked();
  await page.reload();
  await openSettings(page);
  await expect(page.getByRole("radio", { name: /^Lenient/ })).toBeChecked();
});
