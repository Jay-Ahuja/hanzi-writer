import { test, expect, addHskDeck, expectToday, goHome, openDeck } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import { become, listen } from "./sound.ts";
import { drawStroke, medians, WRONG_STROKE, writeCharacter } from "./strokes.ts";

// /polish: every state of the main screens at phone and desktop width, light and dark. Saves
// test-results/polish/<state>-<width>-<scheme>.png and checks each one (see `audit`).

const OUT = "test-results/polish";
const LONG = "Pneumonoultramicroscopicsilicovolcanoconiosisvocabularydecks"; // 60 characters, no space
const ENGLISH = "to exert oneself; ".repeat(12) + LONG;
// The longest meaning in public/data/characters.json (咭).
const MEANING =
  "(Cant.) to guard (from Engl. 'guard'); a card (from Engl. 'card'); young and pretty (from Engl. 'kid')";

/** What's wrong with the screen as shown; empty when nothing is. */
async function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const over = document.documentElement.scrollWidth - window.innerWidth;
    if (over > 0) problems.push(`overflows sideways by ${over}px`);
    const seen = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && !el.closest(".visually-hidden");
    };
    const h1 = [...document.querySelectorAll("h1")].filter(seen).length;
    if (h1 !== 1) problems.push(`${h1} h1s`);

    const names = new Map<string, number>();
    for (const el of document.querySelectorAll<HTMLElement>("button, input, select, textarea")) {
      if (!seen(el)) continue;
      const label = (el as HTMLInputElement).labels?.[0]?.textContent;
      const name = (el.getAttribute("aria-label") ?? label ?? el.textContent ?? "").trim();
      if (!name) problems.push(`a ${el.tagName} with no name`);
      names.set(name, (names.get(name) ?? 0) + 1);
      const box = (el.closest("label.radio, label.reading-pick") ?? el).getBoundingClientRect();
      if (box.height < 43.5) problems.push(`"${name}" is ${Math.round(box.height)}px high`);
      if (el.scrollWidth > el.clientWidth + 1 && el.tagName === "BUTTON")
        problems.push(`"${name}" is clipped`);
    }
    for (const [name, n] of names) if (n > 1) problems.push(`${n} controls named "${name}"`);

    // WCAG contrast of every piece of text, with opacity and translucent backgrounds blended in.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    type Rgb = [number, number, number];
    const rgba = (css: string): [...Rgb, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const blend = (top: [...Rgb, number], alpha: number, under: Rgb) =>
      under.map((u, i) => top[i] * top[3] * alpha + u * (1 - top[3] * alpha)) as Rgb;
    const lum = (c: Rgb) => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const low = new Set<string>();
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      const el = walker.currentNode.parentElement!;
      if (!text || !seen(el) || el.closest("script, option, [aria-disabled=true], :disabled")) continue;
      const chain: Element[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
      let bg: Rgb = [255, 255, 255];
      let alpha = 1;
      for (const e of chain) {
        const s = getComputedStyle(e);
        alpha *= Number(s.opacity);
        bg = blend(rgba(s.backgroundColor), alpha, bg);
      }
      const s = getComputedStyle(el);
      const [hi, lo] = [lum(blend(rgba(s.color), alpha, bg)), lum(bg)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) low.add(`contrast ${ratio.toFixed(2)}: "${text.slice(0, 40)}"`);
    }
    return [...problems, ...low];
  });
}

/** Tab through the screen: every stop must show a focus ring. Returns the ones that don't. */
async function tabStopsWithoutRing(page: Page): Promise<string[]> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const bad: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el.hasAttribute("data-tabbed")) return null;
      el.setAttribute("data-tabbed", "");
      const s = getComputedStyle(el);
      return {
        name: el.getAttribute("aria-label") ?? el.textContent ?? el.tagName,
        ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1,
      };
    });
    if (!stop) break;
    if (!stop.ring) bad.push(`no focus ring: "${stop.name}"`);
  }
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[data-tabbed]")) el.removeAttribute("data-tabbed");
    window.scrollTo(0, 0);
  });
  return bad;
}

/** Hold every fetch whose URL matches, until `release`; from the next page load on. */
async function holdFetches(page: Page, pattern: string) {
  await page.addInitScript((pattern) => {
    const w = window as unknown as { __release?: () => void };
    const real = window.fetch.bind(window);
    const released = new Promise<void>((r) => (w.__release = r));
    window.fetch = async (...args) => {
      if (new RegExp(pattern).test(decodeURIComponent(String(args[0])))) await released;
      return real(...args);
    };
  }, pattern);
}
const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { __release: () => void }).__release());

/** A deck made through the app, as the learner would. */
async function makeDeck(page: Page, name: string, words: string) {
  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Words, one per line").fill(words);
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByRole("region", { name: "Words to add" })).toBeVisible();
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByRole("button", { name: `Options for ${name}` })).toBeVisible();
}

const openHome = async (page: Page, button: string) => {
  await page.getByRole("button", { name: button, exact: true }).click();
};
const back = (page: Page) => page.getByRole("button", { name: "Back", exact: true }).click();
const grid = (page: Page) => page.getByTestId("writing-grid");
const speaker = (page: Page) => page.getByRole("button", { name: "Play the word" });

/** One slot per character, on one line, each wide enough for its 32 px character. */
async function expectSlots(page: Page, count: number) {
  const slots = page.getByRole("list", { name: "Word" }).getByRole("listitem");
  await expect(slots).toHaveCount(count);
  const boxes = await slots.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (const b of boxes) {
    expect(b.width).toBeGreaterThanOrEqual(32);
    expect(b.top).toBe(boxes[0].top);
  }
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [375, 1280]) {
    test.describe(`${width}px ${scheme}`, () => {
      test.use({ colorScheme: scheme, viewport: { width, height: width === 375 ? 667 : 720 } });
      const found: string[] = [];
      const shoot = async (page: Page, state: string, { tab = false } = {}) => {
        await page.screenshot({ path: `${OUT}/${state}-${width}-${scheme}.png`, fullPage: true });
        const problems = [...(await audit(page)), ...(tab ? await tabStopsWithoutRing(page) : [])];
        found.push(...problems.map((p) => `${state}: ${p}`));
      };
      test.beforeEach(() => void (found.length = 0));
      test.afterEach(({ page: _page }, info) => {
        expect(found, `problems in ${info.title}`).toEqual([]);
      });

      test("home: first run, loading, error, normal, none on, all done, outdated", async ({
        page,
        db,
        context,
      }) => {
        await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
        await shoot(page, "home-first-run", { tab: true });
        await db.seed({ reviews: true });
        await page.reload();
        await expectToday(page, 5, 0);
        await shoot(page, "home-normal", { tab: true });
        await openDeck(page, "HSK 1 sample");
        await shoot(page, "home-options", { tab: true });
        await openHome(page, "Turn off HSK 1 sample");
        await expect(page.getByText(/^No decks turned on/)).toBeVisible();
        await shoot(page, "home-none-on");
        await db.reset();
        await page.reload();
        await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
        await makeDeck(page, LONG, "老师\n学生");
        await shoot(page, "home-long");
        await openHome(page, "Settings");
        await db.closeDb();
        await goHome(page);
        await expect(page.getByRole("alert")).toBeVisible();
        await shoot(page, "home-error");
        const again = await page.getByRole("button", { name: "Try again" }).boundingBox();
        expect(again!.width).toBeLessThan(200); // as wide as its words, not the page
        await db.openDb();
        await page.getByRole("button", { name: "Try again" }).click();
        await expectToday(page, 0, 2);
        const other = await context.newPage();
        await other.goto("/icon.svg");
        await other.evaluate(
          () =>
            new Promise<void>((done) => {
              const open = indexedDB.open("hanzi-writer", 9990);
              open.onsuccess = () => (open.result.close(), done());
            }),
        );
        await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
        await shoot(page, "home-outdated");
      });

      test("bookshelf: HSK and own decks, options open, decks turned off, all done", async ({ page, db }) => {
        await db.seed({ reviews: true });
        for (const word of ["老师", "学生", "中国", "谢谢", "你好"]) await db.deleteCard(word);
        await page.goto("/");
        await expect(page.getByRole("heading", { name: "All done for today" })).toBeVisible();
        await shoot(page, "home-all-done");
        await addHskDeck(page, "HSK 1", "Simplified");
        await expect(page.getByRole("button", { name: "Options for HSK 1 · simplified" })).toBeFocused();
        await addHskDeck(page, "HSK 2", "Traditional");
        await expect(page.getByRole("button", { name: "Options for HSK 2 · traditional" })).toBeFocused();
        await openDeck(page, "HSK 2 · traditional");
        await openHome(page, "Turn off HSK 2 · traditional");
        await expect(page.getByRole("button", { name: "Turn on HSK 2 · traditional" })).toBeFocused();
        await makeDeck(page, "Food", "茶\n水");
        await openDeck(page, "Food");
        await openHome(page, "Turn off Food");
        await expect(page.getByRole("button", { name: "Turn on Food" })).toBeFocused();
        await openDeck(page, "HSK 1 · simplified");
        await expect(page.locator(".cover-glyph svg")).toHaveCount(9); // 1 on (the sample deck has no words left), 2 off, 6 on the shelf
        await shoot(page, "home-bookshelf", { tab: true });
      });

      test("bookshelf: loading, adding, a failed add, an empty shelf, many decks with long names", async ({
        page,
        consoleErrors,
      }) => {
        test.slow(); // eleven decks, made one by one
        await holdFetches(page, "data/hsk-1|strokes/");
        await page.goto("/");
        await expect(page.getByRole("button", { name: "Start HSK 1" })).toBeVisible();
        await shoot(page, "home-covers-loading");
        // Feedback must not wait for the network.
        const wait = await page.evaluate(async () => {
          const book = document.querySelector<HTMLElement>('[aria-label="Add HSK 1"]')!;
          const start = performance.now();
          book.click();
          while (!book.textContent!.includes("Adding")) await new Promise(requestAnimationFrame);
          return performance.now() - start;
        });
        expect(wait).toBeLessThan(100);
        await shoot(page, "home-adding");
        await release(page);
        await expect(page.getByRole("button", { name: "Start writing" })).toBeFocused();

        await page.route("**/data/hsk-2.json", (route) => route.fulfill({ status: 500, body: "down" }));
        await openHome(page, "Add HSK 2");
        await expect(page.getByRole("alert")).toBeInViewport();
        await page.screenshot({ path: `${OUT}/home-add-failed-view-${width}-${scheme}.png` });
        await shoot(page, "home-add-failed");
        await page.unroute("**/data/hsk-2.json");
        consoleErrors.length = 0; // the browser logs the deliberate 500

        for (const level of ["2", "3", "4", "5", "6", "7–9"]) {
          await openHome(page, `Add HSK ${level}`);
          await expect(
            page.getByRole("button", { name: `Options for HSK ${level} · simplified` }),
          ).toBeFocused();
        }
        await makeDeck(page, "Words from my Tuesday evening conversation class at the library", "一心一意");
        await makeDeck(page, LONG, "老师\n学生");
        await makeDeck(page, `${LONG} off`, "茶");
        for (const name of ["HSK 5 · simplified", "HSK 7–9 · simplified", `${LONG} off`]) {
          await openDeck(page, name);
          await openHome(page, `Turn off ${name}`);
          await expect(page.getByRole("button", { name: `Turn on ${name}` })).toBeFocused();
        }
        await openDeck(page, LONG);
        await expect(page.getByText("You have every simplified level.")).toBeVisible();
        await expect(page.locator(".cover-glyph svg")).toHaveCount(10); // 7 levels, 3 own decks
        await shoot(page, "home-many", { tab: true });
      });

      test("bookshelf: a four-character next word", async ({ page }) => {
        await makeDeck(page, "Idioms", "一心一意");
        await expect(page.locator(".hero .char-box svg.glyph")).toHaveCount(4);
        await shoot(page, "home-four-characters");
      });

      test("weak: empty, loading, normal, error, practice", async ({ page, db }) => {
        await db.seed({ reviews: true });
        await page.goto("/");
        await openHome(page, "Weak characters");
        await expect(page.getByText(/^No weak characters/)).toBeVisible();
        await shoot(page, "weak-empty");
        await db.seed({
          writingMode: "strokes",
          reviews: true,
          slips: { 老师: [1, 2], 学生: [44, 3], 你好: [1, 1], 中国: [2, 6], 谢谢: [1, 0] },
        });
        await holdFetches(page, "characters\\.json");
        await page.goto("/");
        await openHome(page, "Weak characters");
        await expect(page.getByText("Loading…")).toBeVisible();
        await shoot(page, "weak-loading");
        await release(page);
        await expect(page.getByRole("list", { name: "Weak characters" })).toBeVisible();
        await shoot(page, "weak-normal", { tab: true });
        await openHome(page, "Practise all 9");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "practice-start", { tab: true });
        await drawStroke(page, grid(page), WRONG_STROKE);
        await expect(grid(page)).toHaveAttribute("data-mistakes", "1");
        await writeCharacter(page, grid(page), "学");
        await expect(page.getByText("2 / 9")).toBeVisible();
        await shoot(page, "practice-next");
        await openHome(page, "Leave practice");
        await goHome(page);
        await expect(page.getByRole("button", { name: "Weak characters" })).toBeVisible();
        await db.closeDb();
        await openHome(page, "Weak characters");
        await expect(page.getByRole("alert")).toBeVisible();
        await shoot(page, "weak-error");
      });

      test("freehand: slow shapes, writing, refused, revealing, shapes that fail", async ({
        page,
        db,
        consoleErrors,
      }) => {
        await db.seed({ reviews: true });
        await holdFetches(page, "shapes\\.json");
        await page.goto("/");
        await openHome(page, "Start writing");
        await expect(page.locator(".grid-spinner")).toHaveCSS("opacity", "1");
        await shoot(page, "freehand-loading");
        await release(page);
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        for (const s of medians("学")) await drawStroke(page, grid(page), s);
        await shoot(page, "freehand-writing", { tab: true });
        await openHome(page, "Check");
        await expect(page.getByRole("alert")).toBeVisible();
        await shoot(page, "freehand-refused", { tab: true });
        await openHome(page, "Reveal");
        await expect(grid(page)).toHaveAttribute("data-step", "watch");
        await shoot(page, "freehand-revealing");
        await page.route("**/strokes/shapes.json", (r) => r.fulfill({ status: 503 }));
        await page.goto("/");
        await openHome(page, "Start writing");
        await release(page);
        await expect(page.getByRole("alert")).toBeVisible();
        await shoot(page, "freehand-error", { tab: true });
        consoleErrors.length = 0; // the browser logs the deliberate 503
      });

      test("weaklong: a long meaning in the list and in practice, practice done", async ({ page, db }) => {
        await page.route("**/data/characters.json", (r) =>
          r.fulfill({ json: { 老: ["lǎo", MEANING, "老"], 师: ["shī", "teacher", "巾"] } }),
        );
        await db.seed({ reviews: true, slips: { 老师: [1, 0] } });
        await page.goto("/");
        await openHome(page, "Weak characters");
        await expect(page.getByRole("list", { name: "Weak characters" })).toBeVisible();
        await shoot(page, "weak-long");
        await openHome(page, "Practise it");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "practice-long");
        await expect(grid(page)).toBeInViewport({ ratio: 1 });
        await writeCharacter(page, grid(page), "老");
        await expect(page.getByRole("heading", { name: "Practice done" })).toBeVisible();
        await shoot(page, "practice-done", { tab: true });
      });

      test("learning more: a session's end with every button, word practice, home done for today", async ({
        page,
        db,
      }) => {
        test.setTimeout(60_000);
        await db.seed({ writingMode: "strokes", newPerDay: 1 });
        await page.goto("/");
        await openHome(page, "Start writing");
        for (const char of "老师") {
          await expect(grid(page)).toHaveAttribute("data-char", char);
          await openHome(page, "Tap to skip");
          await expect(grid(page)).toHaveAttribute("data-step", "trace");
          await writeCharacter(page, grid(page), char);
          await expect(grid(page)).toHaveAttribute("data-step", "write");
          await writeCharacter(page, grid(page), char);
        }
        await page.getByRole("button", { name: /^Easy/ }).click();
        await expect(page.getByRole("button", { name: "Learn 4 more words" })).toBeVisible();
        await expect(page.locator(".wall svg.glyph")).toHaveCount(2);
        await shoot(page, "session-done-more", { tab: true });

        await openHome(page, "Practise this word");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await expect(grid(page)).toBeInViewport({ ratio: 1 });
        await shoot(page, "word-practice", { tab: true });
        for (const char of "老师") await writeCharacter(page, grid(page), char);
        await expect(page.getByText("old, aged; experienced")).toBeVisible();
        await expect(page.getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
        await shoot(page, "word-practice-result", { tab: true });
        await openHome(page, "Continue");
        await expect(page.getByRole("heading", { name: "Practice done" })).toBeVisible();
        await shoot(page, "word-practice-done", { tab: true });
        await openHome(page, "Home");
        await expect(page.getByRole("button", { name: "Practise recent words" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Learn 4 more words" })).toBeVisible();
        await openDeck(page, "HSK 1 sample");
        await shoot(page, "home-done-more", { tab: true });
      });

      test("about", async ({ page }) => {
        await openHome(page, "Settings");
        await openHome(page, "About");
        await expect(page.getByRole("list", { name: "Data sources" })).toBeVisible();
        await shoot(page, "about", { tab: true });
      });

      test("stats: normal, loading, long, error", async ({ page, db }) => {
        await db.seed({ reviews: true });
        await page.goto("/");
        await makeDeck(page, LONG, "老师\n学生");
        await db.holdTable("reviewLogs");
        await openHome(page, "Stats");
        await expect(page.getByText("Loading…")).toBeVisible();
        await shoot(page, "stats-loading");
        await db.releaseTable();
        await expect(page.getByRole("list", { name: "Reviews due" })).toBeVisible();
        await shoot(page, "stats-long", { tab: true });
        await goHome(page);
        await expect(page.getByRole("button", { name: "Stats" })).toBeVisible();
        await db.closeDb();
        await openHome(page, "Stats");
        await expect(page.getByRole("alert")).toBeVisible();
        await shoot(page, "stats-error");
      });

      test("study: slow strokes, writing, result, result without details", async ({ page, db }) => {
        await db.seed({ reviews: true });
        await holdFetches(page, "strokes/|characters\\.json");
        await page.goto("/");
        await openHome(page, "Start writing");
        await expect(grid(page)).toBeVisible();
        // Slow strokes: the spinner shows (after 300 ms), and goes once they're in.
        const spinner = page.locator(".grid-spinner");
        await expect(spinner).toHaveCSS("opacity", "1");
        await shoot(page, "writing-loading");
        await release(page);
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await expect(spinner).toHaveCount(0);
        await shoot(page, "writing-normal", { tab: true });
        await expectSlots(page, 2);
        await writeCharacter(page, grid(page), "老");
        await writeCharacter(page, grid(page), "师");
        await expect(page.getByText(/^radical/).first()).toBeVisible();
        await page.waitForTimeout(400); // the replays draw
        await shoot(page, "result-normal", { tab: true });
        await speaker(page).focus();
        await page.keyboard.press("Shift+Tab"); // by keyboard, so the ring shows
        await page.keyboard.press("Tab");
        await expect(speaker(page)).toBeFocused();
        await shoot(page, "result-speaker-focus");
      });

      test("intro: slow strokes, a new word being said, watch, trace, write", async ({ page, db }) => {
        test.setTimeout(60_000);
        await listen(page, { slow: true }); // a word takes 50 times as long, so it is still being said when shot
        await db.seed(); // new words
        await holdFetches(page, "strokes/");
        await page.goto("/");
        await openHome(page, "Start writing");
        await expect(grid(page)).toBeVisible();
        await expect(page.locator(".grid-spinner")).toHaveCSS("opacity", "1");
        // Said as the word appears, strokes or no strokes.
        await expect(speaker(page)).toHaveAttribute("data-playing", "true");
        await shoot(page, "intro-loading");
        await release(page);
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "intro-speaking", { tab: true });
        // The speaker button's focus ring, on the navy band: reached with Tab, read once any transition has settled.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        for (let i = 0; i < 5 && !(await speaker(page).evaluate((el) => el === document.activeElement)); i++)
          await page.keyboard.press("Tab");
        await expect(speaker(page)).toBeFocused();
        await speaker(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
        const ring = await speaker(page).evaluate((el) => {
          const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
          const rgb = (css: string) => {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = css;
            ctx.fillRect(0, 0, 1, 1);
            return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
          };
          const lum = (c: number[]) => {
            const [r, g, b] = c.map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const s = getComputedStyle(el);
          const [hi, lo] = [
            lum(rgb(s.outlineColor)),
            lum(rgb(getComputedStyle(el.closest(".band")!).backgroundColor)),
          ].sort((a, b) => b - a);
          // Where the ring is drawn, and whether it crosses the English above it or the pinyin beside it.
          const grow = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
          const box = el.getBoundingClientRect();
          const crosses = (other: Element) => {
            const o = other.getBoundingClientRect();
            return (
              box.left - grow < o.right &&
              box.right + grow > o.left &&
              box.top - grow < o.bottom &&
              box.bottom + grow > o.top
            );
          };
          const prompt = el.closest(".prompt")!;
          return {
            width: parseFloat(s.outlineWidth),
            contrast: (hi + 0.05) / (lo + 0.05),
            crosses: [
              prompt.querySelector("h1")!,
              prompt.querySelector(".prompt-pinyin")!,
              prompt.querySelector(".steps")!,
            ]
              .filter(crosses)
              .map((e) => e.className || e.tagName),
          };
        });
        expect(ring.width).toBeGreaterThanOrEqual(2);
        expect(ring.contrast).toBeGreaterThanOrEqual(3);
        expect(ring.crosses).toEqual([]);
        await shoot(page, "intro-speaker-focus");
        // The word is over (here: the app was hidden for a moment).
        await become(page, "hidden");
        await become(page, "visible");
        await expect(speaker(page)).toHaveAttribute("data-playing", "false");
        await expect(grid(page)).toHaveAttribute("data-step", "trace", { timeout: 15_000 });
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "intro-trace", { tab: true });
        await writeCharacter(page, grid(page), "老");
        await expect(grid(page)).toHaveAttribute("data-step", "write");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "intro-write", { tab: true });
      });

      test("intro: a tap on the speaker on a slow network, then no audio on this device", async ({
        page,
        db,
      }) => {
        await db.seed();
        for (const word of ["老师", "学生"]) await db.deleteCard(word); // 你好 has no recording
        await holdFetches(page, "data/audio/"); // the list of recordings never arrives
        await page.goto("/");
        await openHome(page, "Start writing");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        // Instant feedback: the icon changes with the tap, long before anything could sound.
        const ms = await page.evaluate(
          () =>
            new Promise<number>((done) => {
              const button = document.querySelector<HTMLElement>('button[aria-label="Play the word"]')!;
              const tapped = performance.now();
              new MutationObserver(() => {
                if (button.dataset.playing === "true") done(performance.now() - tapped);
              }).observe(button, { attributes: true });
              button.click();
            }),
        );
        expect(ms).toBeLessThan(100);
        await shoot(page, "intro-speaker-waiting");
        // Neither a recording in time nor a Mandarin voice (the fixture's device has none).
        await expect(page.getByRole("status")).toHaveText("No audio for this word on this device");
        await shoot(page, "intro-no-audio", { tab: true });
      });

      test("deck: a long word list, editing, a dictionary draft", async ({ page, db }) => {
        await db.seed({ reviews: true });
        await page.goto("/");
        await openDeck(page, "HSK 1 sample");
        await openHome(page, "Edit HSK 1 sample");
        await expect(page.getByRole("list", { name: "Words in this deck" })).toBeVisible();
        await page.getByRole("button", { name: "Edit 老师" }).click();
        await page.getByRole("form", { name: "Edit 老师" }).getByLabel("English").fill(ENGLISH);
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByRole("form", { name: "Edit 老师" })).toHaveCount(0);
        await page.getByRole("button", { name: "Deck settings" }).click();
        await shoot(page, "deck-settings", { tab: true });
        await page.keyboard.press("Escape");
        await openHome(page, "Add words");
        await page.getByLabel("Words, one per line").fill("打\n行");
        await page.getByRole("button", { name: "Look up" }).click();
        await expect(page.getByRole("region", { name: "Words to add" })).toBeVisible();
        await shoot(page, "deck-long", { tab: true });
      });

      test("longword: a seven-character word and the longest HSK prompt", async ({ page }) => {
        await page.goto("/");
        await makeDeck(page, "Long words", "中华人民共和国");
        await openHome(page, "Start writing");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "writing-long-word");
        await expectSlots(page, 7);
        await openHome(page, "Leave session");
        // 呢 is an HSK 1 word; its English is the longest in the lists, over 300 characters.
        const words = (await (await page.request.get("/data/hsk-1.json")).json()) as {
          s: string;
          e: string;
        }[];
        const english = words.find((w) => w.s === "呢")!.e;
        await openDeck(page, "Long words");
        await openHome(page, "Edit Long words");
        await page.getByRole("button", { name: "Edit 中华人民共和国" }).click();
        await page.getByRole("form", { name: "Edit 中华人民共和国" }).getByLabel("English").fill(english);
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByRole("form", { name: "Edit 中华人民共和国" })).toHaveCount(0);
        await back(page);
        await openHome(page, "Start writing");
        await expect(grid(page)).toHaveAttribute("data-ready", "true");
        await shoot(page, "writing-long-prompt");
      });

      test("settings: loading, normal, a choice being saved, audio off, a failed save, error", async ({
        page,
        db,
      }) => {
        await db.seed({ reviews: true });
        await page.goto("/");
        await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
        await db.holdTable("settings"); // reading the settings waits behind it
        await openHome(page, "Settings");
        await expect(page.getByText("Loading…")).toBeVisible();
        await shoot(page, "settings-loading");
        await db.releaseTable();
        await expect(page.getByRole("button", { name: "Export backup" })).toBeVisible();
        await shoot(page, "settings", { tab: true });

        // Instant feedback: the option shows chosen while its save is still waiting.
        const audio = page.getByRole("group", { name: "Audio" });
        const off = audio.getByRole("radio", { name: /^Off/ });
        await db.holdTable("settings");
        const chosenAtOnce = await off.evaluate(async (input: HTMLInputElement) => {
          input.click();
          await new Promise((frame) => requestAnimationFrame(() => requestAnimationFrame(frame)));
          return input.checked;
        });
        expect(chosenAtOnce).toBe(true);
        await expect(page.getByRole("status")).toHaveText("");
        await shoot(page, "settings-saving");
        await db.releaseTable();
        await expect(page.getByRole("status")).toHaveText("Say words automatically: Off.");
        await shoot(page, "settings-audio-off");

        await db.closeDb();
        await audio.getByRole("radio", { name: /^On/ }).click();
        await expect(
          page.getByRole("alert").filter({ hasText: "Couldn't save the audio setting" }),
        ).toBeVisible();
        await expect(off).toBeChecked();
        await shoot(page, "settings-save-error");

        await db.openDb();
        await goHome(page);
        await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
        await db.closeDb();
        await openHome(page, "Settings");
        await expect(
          page.getByRole("alert").filter({ hasText: "Couldn't read your settings" }),
        ).toBeVisible();
        await shoot(page, "settings-error", { tab: true });
        await db.openDb();
      });
    });
  }
}
