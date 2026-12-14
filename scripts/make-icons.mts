// npm run icons: render public/icon.svg into the PNG icons the web app manifest and iOS need
// (public/icons/). Run once after changing the icon; the PNGs are committed. Uses Playwright's
// Chromium, so the 写 in the icon comes from this machine's CJK font.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const SIZES = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "apple-touch-icon.png", size: 180 },
];

const svg = fs.readFileSync("public/icon.svg", "utf8");
fs.mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
try {
  for (const { file, size } of SIZES) {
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
