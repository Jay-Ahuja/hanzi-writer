import { test, expect, openDeck } from "./fixtures.ts";
import { writeCharacter } from "./strokes.ts";
import type { Page } from "@playwright/test";

// Milestone 6: editing a saved card's English and context note (spec AC25, decision #58).

const grid = (page: Page) => page.getByTestId("writing-grid");
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const form = (page: Page, hanzi: string) => page.getByRole("form", { name: `Edit ${hanzi}` });
const gradeButton = (page: Page, grade: string) =>
  result(page)
    .getByRole("group", { name: "Grade" })
    .getByRole("button", { name: new RegExp(`^${grade}`) });

/** 老师 alone, learned and due: write it cleanly to reach its result screen. */
async function resultFor老师(
  page: Page,
  db: { seed(o: object): Promise<void>; deleteCard(h: string): Promise<void> },
) {
  await db.seed({ reviews: true });
  for (const w of ["学生", "你好", "中国", "谢谢"]) await db.deleteCard(w);
  await page.goto("/");
  await page.getByRole("button", { name: "Start writing" }).click();
  await writeCharacter(page, grid(page), "老");
  await writeCharacter(page, grid(page), "师");
  await expect(result(page)).toBeVisible();
}

test("editing English and note on the result screen saves them and the next prompt shows them", async ({
  page,
  db,
}) => {
  await resultFor老师(page, db);
  const edit = result(page).getByRole("button", { name: "Edit English and note" });
  await edit.click();
  const english = form(page, "老师").getByLabel("English");
  await expect(english).toBeFocused();
  await expect(english).toHaveValue("teacher");

  await english.click(); // a tap into the field, as on a phone: not "tap anywhere to continue"
  await english.fill("instructor");
  await form(page, "老师").getByLabel("Context note").click();
  await form(page, "老师").getByLabel("Context note").fill("(at school)");
  await form(page, "老师").getByRole("button", { name: "Save" }).click();

  await expect(form(page, "老师")).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(result(page).getByText("instructor (at school)")).toBeVisible();
  // Clicking in the form didn't count as "tap anywhere": the word is still waiting for its grade.
  expect(await db.sessionLogs()).toEqual([]);
  expect((await db.dump()).cards).toEqual([
    expect.objectContaining({ hanzi: "老师", english: "instructor", contextNote: "(at school)" }),
  ]);

  await gradeButton(page, "Again").click(); // comes back in this session
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect(page.getByRole("heading", { name: "instructor (at school)" })).toBeVisible();
});

test("the edit form closes on Escape without saving, and marks English left blank or showing the answer", async ({
  page,
  db,
}) => {
  await resultFor老师(page, db);
  const edit = result(page).getByRole("button", { name: "Edit English and note" });
  await edit.click();
  await form(page, "老师").getByLabel("English").fill("changed");
  await page.keyboard.press("Escape");
  await expect(form(page, "老师")).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(result(page).getByText("teacher", { exact: true })).toBeVisible();

  // While the form is open the grades wait: a tap on one neither grades the word nor drops the edit.
  await edit.click();
  await form(page, "老师").getByLabel("English").fill("half-typed");
  await expect(result(page).getByText("Tap anywhere to continue")).toBeHidden();
  await expect(gradeButton(page, "Good")).toHaveAttribute("aria-disabled", "true");
  await gradeButton(page, "Good").click({ force: true }); // aria-disabled, but still tappable
  await expect(form(page, "老师").getByLabel("English")).toHaveValue("half-typed");
  expect(await db.sessionLogs()).toEqual([]);
  await form(page, "老师").getByRole("button", { name: "Cancel" }).click(); // the tap left focus on Good
  await expect(result(page).getByText("Tap anywhere to continue")).toBeVisible();

  await edit.click();
  const english = form(page, "老师").getByLabel("English");
  const note = form(page, "老师").getByLabel("Context note");
  await english.fill("");
  await note.fill("(not 老)");
  await form(page, "老师").getByRole("button", { name: "Save" }).click();
  await expect(english).toHaveAttribute("aria-invalid", "true");
  await expect(english).toHaveAccessibleDescription("English can't be empty");
  await expect(note).toHaveAccessibleDescription("The note can't contain 老 or 师: it would show the answer");
  await expect(english).toBeFocused();
  expect((await db.dump()).cards[0]).toMatchObject({ english: "teacher", contextNote: "" });
});

test("a save that fails keeps the form and what was typed, and Save again saves it", async ({ page, db }) => {
  await resultFor老师(page, db);
  await result(page).getByRole("button", { name: "Edit English and note" }).click();
  await form(page, "老师").getByLabel("English").fill("instructor");
  await db.closeDb();
  await form(page, "老师").getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Couldn't save the English and note" }),
  ).toBeVisible();
  await expect(form(page, "老师").getByLabel("English")).toHaveValue("instructor");

  await db.openDb();
  await form(page, "老师").getByRole("button", { name: "Save" }).click();
  await expect(form(page, "老师")).toBeHidden();
  await expect(result(page).getByText("instructor")).toBeVisible();
  expect((await db.dump()).cards[0]).toMatchObject({ english: "instructor" });
});

test("editing a word from a custom deck's word list saves its English and note", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openDeck(page, "HSK 1 sample");
  await page.getByRole("button", { name: "Edit HSK 1 sample" }).click();
  const words = page.getByRole("list", { name: "Words in this deck" });
  const edit = words.getByRole("button", { name: "Edit 学生" });
  await edit.click();
  await expect(form(page, "学生").getByLabel("English")).toBeFocused();
  await form(page, "学生").getByLabel("English").fill("pupil");
  await form(page, "学生").getByLabel("Context note").fill("(in class)");
  await form(page, "学生").getByRole("button", { name: "Save" }).click();

  await expect(form(page, "学生")).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(words.getByRole("listitem").filter({ hasText: "学生" })).toContainText("pupil (in class)");
  const cards = (await db.dump()).cards.filter((c) => c.hanzi === "学生");
  expect(cards).toEqual([expect.objectContaining({ english: "pupil", contextNote: "(in class)" })]);

  await edit.click();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
});

test("a successful edit in the word list clears an earlier action's error", async ({ page, db }) => {
  await db.seed();
  await page.goto("/");
  await openDeck(page, "HSK 1 sample");
  await page.getByRole("button", { name: "Edit HSK 1 sample" }).click();
  const words = page.getByRole("list", { name: "Words in this deck" });
  await db.closeDb();
  await words.getByRole("button", { name: "Remove 你好" }).click();
  await page.getByRole("group", { name: "Remove 你好?" }).getByRole("button", { name: "Remove" }).click();
  const failed = page.getByRole("alert").filter({ hasText: "Couldn't remove the word" });
  await expect(failed).toBeVisible();
  await page.keyboard.press("Escape");

  await db.openDb();
  await words.getByRole("button", { name: "Edit 学生" }).click();
  await form(page, "学生").getByLabel("English").fill("pupil");
  await form(page, "学生").getByRole("button", { name: "Save" }).click();
  await expect(form(page, "学生")).toBeHidden();
  await expect(failed).toBeHidden();
  await expect(words).toContainText("pupil");
});
