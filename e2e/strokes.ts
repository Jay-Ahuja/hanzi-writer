import fs from "node:fs";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";

type Point = [number, number];

/** Stroke medians for a character, from the same stroke data the app serves. */
export function medians(char: string): Point[][] {
  const file = path.resolve(import.meta.dirname, "..", "public", "strokes", `${char}.json`);
  return (JSON.parse(fs.readFileSync(file, "utf8")) as { medians: Point[][] }).medians;
}

// Make Me a Hanzi coordinates: x 0..1024, y -124..900, with y pointing up. Mirrors
// Hanzi Writer's Positioner so a median lands where the grid draws that stroke.
const FROM = { x: 0, y: -124 };
const TO = { x: 1024, y: 900 };

async function toScreen(grid: Locator) {
  const size = Number(await grid.getAttribute("data-size"));
  const padding = Number(await grid.getAttribute("data-padding"));
  const box = await grid.boundingBox(); // the writer's SVG fills the grid exactly
  if (!box || !size) throw new Error("writing grid has no size");
  const inner = size - 2 * padding;
  const scale = Math.min(inner / (TO.x - FROM.x), inner / (TO.y - FROM.y));
  const xOffset = -FROM.x * scale + padding + (inner - scale * (TO.x - FROM.x)) / 2;
  const yOffset = -FROM.y * scale + padding + (inner - scale * (TO.y - FROM.y)) / 2;
  return ([x, y]: Point) => ({ x: box.x + x * scale + xOffset, y: box.y + size - yOffset - y * scale });
}

/**
 * Draw one stroke through the given points (character coordinates) with the mouse. With
 * `release: false` the pen stays down, so a test can look at the stroke before it is checked.
 */
export async function drawStroke(
  page: Page,
  grid: Locator,
  points: Point[],
  { release = true } = {},
): Promise<void> {
  const map = await toScreen(grid);
  const screen = points.map(map);
  await page.mouse.move(screen[0].x, screen[0].y);
  await page.mouse.down();
  for (const p of screen.slice(1)) await page.mouse.move(p.x, p.y, { steps: 4 });
  if (release) await page.mouse.up();
}

/**
 * Write a character correctly, stroke by stroke from stroke `from` (default 0) up to, not
 * including, stroke `to` (default: the end), waiting for each stroke to be taken. On a freehand
 * grid the finished character is then checked with Check.
 */
export async function writeCharacter(
  page: Page,
  grid: Locator,
  char: string,
  { from = 0, to = Infinity } = {},
): Promise<void> {
  await expect(grid).toHaveAttribute("data-char", char); // not the previous character's grid
  await expect(grid).toHaveAttribute("data-ready", "true");
  const strokes = medians(char);
  for (const [i, stroke] of strokes.entries()) {
    if (i < from || i >= to) continue;
    await drawStroke(page, grid, stroke);
    if (i < strokes.length - 1) await expect(grid).toHaveAttribute("data-strokes-done", String(i + 1));
  }
  if (to >= strokes.length && (await grid.getAttribute("data-mode")) === "freehand") {
    await page.getByRole("button", { name: "Check" }).click();
  }
}

/**
 * Go through a new word's intro for one character without checking it (e2e/intro.spec.ts does):
 * wait out the animation, trace the character, and stop on its from-memory step.
 */
export async function passIntro(page: Page, grid: Locator, char: string): Promise<void> {
  await expect(grid).toHaveAttribute("data-char", char);
  await expect(grid).toHaveAttribute("data-step", "trace", { timeout: 15_000 });
  await writeCharacter(page, grid, char);
  await expect(grid).toHaveAttribute("data-step", "write");
}

/** Light-theme colours the app gives Hanzi Writer (`--writer-*` tokens in src/index.css), as computed RGB. */
export const HINT_RGB = "108, 172, 228"; // a hint: the next stroke, highlighted
export const OUTLINE_RGB = "185, 217, 235"; // the whole character's outline, after Reveal

/**
 * How many strokes the learner can see on the grid: Hanzi Writer paths (the learner's own ink
 * and the character's accepted strokes) whose effective opacity, ancestors included, is above 0.
 * With `rgb` ("r, g, b"), only paths drawn in that colour count (e.g. HINT_RGB).
 */
export function visibleStrokes(grid: Locator, rgb?: string): Promise<number> {
  return visiblePaths(grid.locator(".grid-writer svg"), rgb);
}

/**
 * Which strokes in one colour are visible, by stroke number: Hanzi Writer draws one path per
 * stroke in each layer, in stroke order, so a hint on stroke 2 gives [1].
 */
export function visibleStrokeIndexes(grid: Locator, rgb: string): Promise<number[]> {
  return grid.locator(".grid-writer svg").evaluate((svg, rgb) => {
    const shown = (el: Element | null): boolean => {
      for (; el && el !== svg; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.display === "none" || Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const colour = (p: Element) => (getComputedStyle(p).stroke.match(/\d+/g) ?? []).slice(0, 3).join(", ");
    const layer = Array.from(svg.querySelectorAll("path")).filter(
      (p) => !p.closest("defs") && colour(p) === rgb,
    );
    return layer.flatMap((p, i) => (shown(p) ? [i] : []));
  }, rgb);
}

/** Visible stroke paths in any Hanzi Writer SVG (see visibleStrokes). */
export function visiblePaths(svgLocator: Locator, rgb?: string): Promise<number> {
  return svgLocator.evaluate((svg, rgb) => {
    const shown = (el: Element | null): boolean => {
      for (; el && el !== svg; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.display === "none" || Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const colour = (p: Element) => (getComputedStyle(p).stroke.match(/\d+/g) ?? []).slice(0, 3).join(", ");
    return Array.from(svg.querySelectorAll("path")).filter(
      (p) => !p.closest("defs") && shown(p) && (!rgb || colour(p) === rgb),
    ).length;
  }, rgb);
}

/** A short stroke across the bottom-left corner, where no seed character has a stroke. */
export const WRONG_STROKE: Point[] = [
  [40, -80],
  [120, -60],
  [200, -40],
];

/**
 * Wait until a service worker controls the page: it has installed (the precache is complete)
 * and activated. A plain check, polled: an async check here (awaiting serviceWorker.ready) let the
 * wait end before any worker controlled the page (seen 2026-12-14).
 */
export async function waitForOffline(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 120_000,
    polling: 250,
  });
}
