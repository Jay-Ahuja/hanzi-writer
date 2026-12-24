import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// Shipping a library's code means shipping its licence notice. public/data/LICENSES.txt is committed;
// this fails when a runtime dependency is added, or its notice changes, without updating it.
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const shipped = flat(readFileSync("public/data/LICENSES.txt", "utf8"));
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8")) as {
  dependencies: Record<string, string>;
};

// react-dom bundles scheduler; the service worker bundles Workbox.
test.each([...Object.keys(dependencies), "scheduler", "workbox-core"])(
  "LICENSES.txt has %s's licence notice",
  (name) => {
    const dir = join("node_modules", name);
    // An Apache-2.0 library's NOTICE (Dexie's) has to be passed on too.
    const files = readdirSync(dir).filter((f) => /^(licen[sc]e|notice)/i.test(f));
    expect(
      files.some((f) => /^licen/i.test(f)),
      `${name} has a licence file`,
    ).toBe(true);
    for (const f of files) expect(shipped).toContain(flat(readFileSync(join(dir, f), "utf8")));
  },
);

test("LICENSES.txt has the MIT notice of the HSK vocabulary the data is built from", () => {
  expect(shipped).toContain("complete-hsk-vocabulary");
  expect(shipped).toMatch(/Copyright \(c\) \d{4} Yanis Zafir/);
});
