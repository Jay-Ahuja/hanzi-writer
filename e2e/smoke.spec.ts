import { test, expect } from "./fixtures.ts";

test("home page loads with one h1", { tag: "@live" }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Hanzi Writer");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hanzi Writer");
});

test("reads live data from IndexedDB, not a build-time snapshot", async ({ page, db }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
  await db.seed();
  await page.reload();
  const list = page.getByRole("list", { name: "Decks" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("HSK 1 sample");
  await expect(list).toContainText("0 of 5 learned");
});
