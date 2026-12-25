import { test, expect } from "./fixtures.ts";
import { medians, OUTLINE_RGB, visibleStrokes, writeCharacter } from "./strokes.ts";
import type { Locator, Page } from "@playwright/test";

// Milestone 7: light and dark themes follow the system setting (AC24).

const grid = (page: Page) => page.getByTestId("writing-grid");

/** WCAG contrast ratio between two computed CSS colours ("rgb(r, g, b)"). */
function contrastIn(page: Page, fg: string, bg: string): Promise<number> {
  return page.evaluate(
    ([a, b]) => {
      const lum = (c: string) => {
        const [r, g, bl] = (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
          const s = Number(v) / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    },
    [fg, bg] as const,
  );
}

const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** The colours of the strokes visible on the grid. */
function strokeColours(g: Locator): Promise<string[]> {
  return g.locator(".grid-writer svg").evaluate((svg) => {
    const shown = (el: Element | null): boolean => {
      for (; el && el !== svg; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.display === "none" || Number(s.opacity) === 0) return false;
      }
      return true;
    };
    const paths = Array.from(svg.querySelectorAll("path")).filter((p) => !p.closest("defs") && shown(p));
    return [...new Set(paths.map((p) => getComputedStyle(p).stroke))];
  });
}

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme} system theme: the page, the ink on the grid and the tone colours are readable (AC24)`, async ({
    page,
    db,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await db.seed({ writingMode: "strokes", reviews: true });
    await page.goto("/");
    const bg = await pageBackground(page);
    const text = await page.evaluate(() => getComputedStyle(document.body).color);
    if (scheme === "dark") expect(await contrastIn(page, "rgb(0, 0, 0)", bg)).toBeLessThan(1.5);
    else expect(await contrastIn(page, "rgb(255, 255, 255)", bg)).toBeLessThan(1.1);
    expect(await contrastIn(page, text, bg)).toBeGreaterThan(7);

    // The accepted strokes are written in ink that stands out from the page.
    await page.getByRole("button", { name: "Start writing" }).click();
    await writeCharacter(page, grid(page), "老", { to: 2 });
    await expect.poll(() => visibleStrokes(grid(page))).toBeGreaterThanOrEqual(2);
    for (const c of await strokeColours(grid(page))) expect(await contrastIn(page, c, bg)).toBeGreaterThan(3);

    // Reveal leaves the character's outline to trace: visible, but quieter than the ink.
    await page.getByRole("button", { name: "Reveal" }).click();
    await expect(grid(page)).toHaveAttribute("data-revealing", "false", { timeout: 15_000 });
    const n = medians("老").length;
    if (scheme === "light") {
      await expect.poll(() => visibleStrokes(grid(page), OUTLINE_RGB)).toBe(n);
    } else {
      // Not the light theme's near-white outline, which would glare on a dark page.
      expect(await visibleStrokes(grid(page), OUTLINE_RGB)).toBe(0);
      const outline = await page.evaluate(() =>
        getComputedStyle(document.body).getPropertyValue("--writer-outline"),
      );
      expect(outline.trim()).not.toBe("");
    }
    const colours = await strokeColours(grid(page));
    for (const c of colours) expect(await contrastIn(page, c, bg)).toBeGreaterThan(1.3);

    // Result screen: tone colours (1 red, 2 green, 3 blue, 4 purple, neutral grey) read as text.
    await page.getByRole("button", { name: "Leave session" }).click();
    await page.getByRole("button", { name: "Start writing" }).click();
    await writeCharacter(page, grid(page), "老");
    await writeCharacter(page, grid(page), "师");
    const result = page.getByRole("region", { name: "Result" });
    await expect(result).toBeVisible();
    // The breakdown's pinyin comes with the character table, which can load after the result shows.
    await expect(result.locator(".breakdown [class^='tone-']")).toHaveCount(2);
    const tones = await result.locator("[class^='tone-']").evaluateAll((els) =>
      els.map((e) => [
        getComputedStyle(e).color,
        // The word and its pinyin are on the navy band, the breakdown on the page.
        getComputedStyle(e.closest(".band") ?? document.body).backgroundColor,
      ]),
    );
    expect(new Set(tones.map(([, on]) => on)).size).toBe(2);
    for (const [c, on] of tones) expect(await contrastIn(page, c, on)).toBeGreaterThanOrEqual(4.5);
  });
}
