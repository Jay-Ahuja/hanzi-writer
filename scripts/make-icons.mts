// npm run icons: render public/icon.svg into the PNG icons the web app manifest and iOS need
// (public/icons/). Run once after changing the icon; the PNGs are committed. Uses Playwright's
// Chromium. iOS and Android cut the corners themselves, so their icons are full squares; Android
// may cut to a circle, so the maskable one also draws the picture smaller (the middle 80% is safe).
import { chromium } from "@playwright/test";
import fs from "node:fs";

const svg = fs.readFileSync("public/icon.svg", "utf8");

/** `text` with its one `from` replaced; fails loudly if the icon no longer has it. */
function swap(text: string, from: string, to: string): string {
  if (text.split(from).length !== 2) throw new Error(`public/icon.svg must contain ${from} exactly once`);
  return text.replace(from, to);
}
const square = swap(svg, ' rx="96"', "");
const maskable = swap(square, '<g id="art">', '<g id="art" transform="translate(66 66) scale(0.74)">');

const ICONS = [
  { file: "icon-192.png", size: 192, svg },
  { file: "icon-512.png", size: 512, svg },
  { file: "icon-maskable-512.png", size: 512, svg: maskable },
  { file: "apple-touch-icon.png", size: 180, svg: square },
];

fs.mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
try {
  for (const { file, size, svg } of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    await page.screenshot({ path: `public/icons/${file}`, omitBackground: true });
    await page.close();
    console.log(`public/icons/${file}`);
  }
} finally {
  await browser.close();
}
