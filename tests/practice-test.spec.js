import { test, expect } from "@playwright/test";
import {
  testRanks,
  testQuestionBank,
  getQuestionPool,
  createTestQuestions,
  summarizeTest,
  checkPracticeAnswer,
  getChoiceExplanation,
} from "../src/practice-test-content.js";
import { getMissedQuestions, sanitizeMissed, updateMissed } from "../src/review-history.js";
import { getFlashcards, getPronunciation, shuffleFlashcards } from "../src/flashcards-content.js";
import {
  createQuestionChoices,
  createChoiceSets,
  validQuestionChoices,
  getMultiSelectAnswers,
  gradeMultiSelect,
} from "../src/practice-test-choices.js";
import { getMultiSelectDefinition } from "../src/practice-test-multiselect.js";
import { studySections } from "../src/study-content.js";

const unscoredQuestion = {
  id: "fixture:open-response",
  category: "general",
  prompt: "Open response",
  answer: "",
  hasAnswer: false,
};

async function openTest(page) {
  await page.getByRole("button", { name: /Practice Test Vocabulary/ }).click();
  await expect(page.locator("#practice-test")).toBeVisible();
}

async function seedQuestions(
  page,
  ids,
  rank = "rokyu",
  multipleChoice = false,
  format = "mixed",
) {
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.addInitScript(
    ({ questionIds, target, choiceSets, answerFormat }) => {
      if (!localStorage.getItem("wj:test:session"))
        localStorage.setItem(
          "wj:test:session",
          JSON.stringify({
            config: {
              rank: target,
              categories: ["vocabulary", "general"],
              count: "all",
              format: answerFormat,
            },
            questionIds,
            choiceSets,
            answers: {},
            index: 0,
            stage: "active",
          }),
        );
    },
    {
      questionIds: ids,
      target: rank,
      answerFormat: format,
      choiceSets: multipleChoice
        ? createChoiceSets(
            ids.map((id) =>
              testQuestionBank.find((question) => question.id === id),
            ),
          )
        : undefined,
    },
  );
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await openTest(page);
}

test("flashcards retain cumulative vocabulary, correct language direction, and shuffle membership", () => {
  const counts = [38, 70, 103, 142, 168, 201];
  for (const [index, rank] of testRanks.entries()) {
    const cards = getFlashcards(rank.id);
    expect(cards).toHaveLength(counts[index]);
    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
    expect(new Set(shuffleFlashcards(cards, () => 0).map((card) => card.id))).toEqual(new Set(cards.map((card) => card.id)));
    expect(cards.every((card) => card.category === "general"
      ? Boolean(card.prompt)
      : Boolean(card.english && card.japanese))).toBeTruthy();
  }
  const cards = getFlashcards("sankyu");
  expect(cards.find((card) => card.english === "Left").japanese).toBe("Hidari");
  expect(cards.find((card) => card.english === "Right").japanese).toBe("Migi");
  expect(cards.find((card) => card.japanese === "Shintai").english).toBe("Body movement/locomotion");
  expect(cards.find((card) => card.japanese === "Debana").english).toBe("The instant an opportunity for attack appears");
  const generalCards = cards.filter((card) => card.category === "general");
  expect(generalCards.length).toBeGreaterThan(0);
  expect(generalCards.every((card) => card.prompt && card.english !== undefined)).toBeTruthy();
  expect(getPronunciation("Hajime")).toBe("HA-JEE-MEH");
  expect(getPronunciation("Dojo")).toBe("DOH-JOH");
  expect(getPronunciation("Tsugi Ashi")).toBe("SOO-GEE AH-SHEE");
  expect(getPronunciation("Ayumi Ashi")).toBe("AH-YOO-MEE AH-SHEE");
  const excluded = new Set(["Body movement/locomotion", "The instant an opportunity for attack appears"]);
  const japaneseAnswers = new Set(testQuestionBank.filter((question) => question.category === "vocabulary").map((question) => question.answer));
  for (const answer of japaneseAnswers) {
    if (!excluded.has(answer)) expect(getPronunciation(answer)).not.toBe("");
  }
});

test("flashcard answer presentation preserves prose and every structured answer item", () => {
  const cards = getFlashcards("ikkyu");
  const presentation = (id) => cards.find((card) => card.id === id).presentation;
  expect(presentation("sankyu:general:14:1:1").items.map((item) => item.lead)).toEqual([
    "Kayla Harrison", "Travis Stevens", "Ronda Rousey", "Marti Malloy",
  ]);
  expect(presentation("sankyu:general:14:1:1").note).toBe("Any 3 of these 4 verified examples. This is not an exhaustive list of American Olympic judo medalists.");
  expect(presentation("gokyu:general:10:0:3").items).toEqual([
    { lead: "Osaekomi Waza", gloss: "Hold-down Techniques", detail: "" },
    { lead: "Shime Waza", gloss: "Choking Techniques", detail: "" },
    { lead: "Kansetsu Waza", gloss: "Arm-Locking Techniques", detail: "" },
  ]);
  expect(presentation("gokyu:general:10:0:0").items).toEqual([
    { lead: "Tachi Waza", gloss: "standing", detail: "" },
    { lead: "Sutemi Waza", gloss: "sacrifice", detail: "" },
  ]);
  for (const [id, start] of [["rokyu:general:8:0:6", 1], ["ikkyu:general:18:1:1", 11]]) {
    expect(presentation(id).layout).toBe("numbers");
    expect(presentation(id).items.map((item) => item.gloss)).toEqual(Array.from({ length: 10 }, (_, index) => String(start + index)));
  }
  expect(presentation("rokyu:general:8:0:5").items.map((item) => [item.lead, item.gloss])).toEqual([
    ["Kuzushi", "Off-Balance"], ["Tsukuri", "Entrance"], ["Kake", "Execution"],
  ]);
  expect(presentation("sankyu:general:14:1:4").items.map((item) => item.lead)).toEqual(["Ikkyu", "Nikyu", "Sankyu", "Yonkyu", "Gokyu", "Rokyu"]);
  expect(presentation("sankyu:general:14:1:4").layout).toBe("numbers");
  expect(presentation("sankyu:general:14:1:5").items.map((item) => item.gloss)).toEqual(["upper seat", "lower seat", "upper seat", "lower side"]);
  expect(presentation("yonkyu:general:12:1:2").items[0].gloss).toBe("Mutual Benefit and Welfare");
  for (const id of ["sankyu:general:14:1:3", "nikyu:general:16:0:1"]) {
    expect(presentation(id).items).toHaveLength(5);
    expect(presentation(id).layout).toBe("list");
  }
  expect(presentation("nikyu:general:16:0:0").items).toHaveLength(4);
  expect(presentation("nikyu:general:16:0:4").items.map((item) => item.lead)).toEqual(["Dangerous techniques", "Those only using muscle"]);
  expect(presentation("ikkyu:general:18:1:0").items).toHaveLength(11);
  expect(presentation("ikkyu:general:18:1:0").items.find((item) => item.lead === "Yuko")).toEqual({
    lead: "Yuko", gloss: "", detail: "",
  });
  expect(cards.find((card) => card.japanese === "Yuko").english).toBe("Quarter Point/Advantage");
  const goal = cards.find((card) => card.prompt.includes("ultimate goal"));
  expect(goal.presentation.items).toEqual([{ lead: goal.english, gloss: "", detail: "" }]);
  expect(goal.presentation.layout).toBe("prose");
  expect(presentation("sankyu:general:14:1:0").items[0].lead).toBe("Annmarie Burns (1984)");
  expect(cards.some((card) => card.id === "ikkyu:general:18:1:3")).toBe(false);
  expect(getQuestionPool("ikkyu").some((question) => question.id === "ikkyu:general:18:1:3")).toBe(false);
  expect(getQuestionPool("ikkyu")).toHaveLength(201);
});

test("flashcard answer layouts are readable across the full general deck and duplex print", async ({ page }) => {
  test.setTimeout(120000);
  const cards = getFlashcards("ikkyu");
  const general = cards.filter((card) => card.category === "general");
  const order = [...general, ...cards.filter((card) => card.category === "vocabulary")].map((card) => card.id);
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript((questionIds) => {
    localStorage.setItem("wj:cards:state", JSON.stringify({ rank: "ikkyu", direction: "japanese", order: questionIds, index: 0, flipped: true }));
    window.print = () => {};
  }, order);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const examples = new Set(["sankyu:general:14:1:1", "gokyu:general:10:0:3", "gokyu:general:10:0:0", "rokyu:general:8:0:6", "yonkyu:general:12:1:0", "rokyu:general:8:0:5", "sankyu:general:14:1:4", "sankyu:general:14:1:3", "nikyu:general:16:0:1", "sankyu:general:14:1:5"]);
  for (const width of [680, 320, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("./", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
    for (const [index, card] of general.entries()) {
      if (index > 0) {
        await page.locator("#cards-next").click();
        await page.locator("#cards-face").click();
      }
      const content = page.locator("#cards-answer");
      await expect(content).toBeVisible();
      await expect(content.locator(".card-answer-item strong")).toHaveText(card.presentation.items.map((item) => item.lead));
      await expect(content.locator(".card-answer-gloss")).toHaveText(card.presentation.items.filter((item) => item.gloss).map((item) => item.gloss));
      if (card.presentation.items.some((item) => item.gloss)) {
        await expect(content.locator("em").first()).toHaveCSS("font-weight", "400");
        await expect(content.locator("em").first()).toHaveCSS("font-style", "italic");
        const stacked = await content.locator(".card-answer-gloss").evaluateAll((glosses) => glosses.every((gloss) => {
          const term = gloss.previousElementSibling;
          return term.tagName === "STRONG" && gloss.getBoundingClientRect().top >= term.getBoundingClientRect().bottom - 1;
        }));
        expect(stacked, `${card.id}: meanings below terms at ${width}px`).toBe(true);
      }
      const layout = await page.locator(".flashcard-back").evaluate((face) => {
        const bounds = face.getBoundingClientRect();
        const children = [...face.children].filter((child) => !child.hidden);
        const rectangles = children.map((child) => child.getBoundingClientRect());
        return {
          contained: [...face.querySelectorAll(".card-answer-item, .card-answer-note"), ...children].every((child) => {
            const rect = child.getBoundingClientRect();
            return rect.left >= bounds.left && rect.right <= bounds.right + 1 && rect.top >= bounds.top && rect.bottom <= bounds.bottom;
          }),
          separated: rectangles.every((rect, position) => position === 0 || rect.top >= rectangles[position - 1].bottom - 1),
        };
      });
      expect(layout, `${card.id} at ${width}px`).toEqual({ contained: true, separated: true });
      if (card.id === "sankyu:general:14:1:4") {
        const positions = await content.locator(".card-answer-item").evaluateAll((items) => items.map((item) => {
          const bounds = item.getBoundingClientRect();
          return { left: bounds.left, top: bounds.top };
        }));
        expect(positions[1].left).toBeCloseTo(positions[0].left, 0);
        expect(positions[2].left).toBeCloseTo(positions[0].left, 0);
        expect(positions[3].left).toBeGreaterThan(positions[0].left);
        expect(positions[4].left).toBeCloseTo(positions[3].left, 0);
        expect(positions[5].left).toBeCloseTo(positions[3].left, 0);
        for (let row = 0; row < 3; row++) expect(positions[row].top).toBeCloseTo(positions[row + 3].top, 0);
        expect(positions[0].top).toBeLessThan(positions[1].top);
        expect(positions[1].top).toBeLessThan(positions[2].top);
      }
      if (examples.has(card.id) && (width === 680 || width === 320)) {
        await page.locator("#cards-face").screenshot({ path: test.info().outputPath(`answer-${width}-${index}.png`) });
      }
    }
  }
  await page.getByRole("button", { name: "Print flashcards" }).click();
  await expect(page.locator(".print-sheet")).toHaveCount(52);
  await expect(page.locator(".print-front .print-card-language")).toHaveCount(0);
  await expect(page.locator(".print-front .print-card-prompt")).toHaveCount(cards.length);
  for (const [index, id] of order.entries()) {
    const frontSlot = index % 8;
    const backSlot = frontSlot % 2 === 0 ? frontSlot + 1 : frontSlot - 1;
    const sheetIndex = Math.floor(index / 8) * 2;
    await expect(page.locator(".print-sheet").nth(sheetIndex).locator(".print-card").nth(frontSlot)).toHaveAttribute("data-card-id", id);
    await expect(page.locator(".print-sheet").nth(sheetIndex + 1).locator(".print-card").nth(backSlot)).toHaveAttribute("data-card-id", id);
    const pair = page.locator(`.print-card[data-card-id="${id}"]`);
    await expect(pair.locator(".print-card-number")).toHaveText([String(index + 1), String(index + 1)]);
    const rank = cards.find((card) => card.id === id).rank;
    await expect(pair.locator(".print-card-rank")).toHaveText([rank, rank]);
  }
  for (const card of general) {
    const printed = page.locator(`.print-back [data-card-id="${card.id}"]`);
    await expect(printed.locator(".card-answer-item strong")).toHaveText(card.presentation.items.map((item) => item.lead));
    await expect(printed.locator(".card-answer-gloss")).toHaveText(card.presentation.items.filter((item) => item.gloss).map((item) => item.gloss));
  }
  await page.emulateMedia({ media: "print" });
  expect(await page.locator(".print-card-prompt").evaluateAll((prompts) => prompts.every((prompt) => {
    const minimum = prompt.closest(".print-card").dataset.category === "general" ? 26 : 34;
    return Number.parseFloat(getComputedStyle(prompt).fontSize) >= minimum;
  }))).toBe(true);
  expect(await page.locator(".print-back .card-answer-gloss").evaluateAll((glosses) => glosses.every((gloss) => {
    const term = gloss.previousElementSibling;
    return term.tagName === "STRONG" && gloss.getBoundingClientRect().top >= term.getBoundingClientRect().bottom - 1;
  }))).toBe(true);
  const wrappedRanks = await page.locator(".print-card-rank").evaluateAll((ranks) => ranks.filter((rank) => {
    const range = document.createRange();
    range.selectNodeContents(rank);
    const rects = [...range.getClientRects()];
    const bounds = rank.getBoundingClientRect();
    return rects.length !== 1 || rects.some((rect) => rect.left < bounds.left - 1 || rect.right > bounds.right + 1);
  }).map((rank) => rank.textContent));
  expect(wrappedRanks).toEqual([]);
  const overflowing = await page.locator(".print-card:not(.print-card-spacer)").evaluateAll((printed) => printed.filter((card) => {
    const bounds = card.getBoundingClientRect();
    return card.scrollHeight > card.clientHeight + 1 || [...card.querySelectorAll(".card-answer-item, .card-answer-note, .print-card-prompt")].some((item) => {
      const rect = item.getBoundingClientRect();
      return rect.left < bounds.left || rect.right > bounds.right + 1 || rect.top < bounds.top || rect.bottom > bounds.bottom + 1;
    });
  }).map((card) => card.dataset.cardId));
  expect(overflowing).toEqual([]);
  const footerIssues = await page.locator(".print-card:not(.print-card-spacer)").evaluateAll((printed) => printed.filter((card) => {
    const bounds = card.getBoundingClientRect();
    const footer = card.querySelector(".print-card-footer").getBoundingClientRect();
    const number = card.querySelector(".print-card-number").getBoundingClientRect();
    const rank = card.querySelector(".print-card-rank").getBoundingClientRect();
    const content = [...card.children].filter((child) => !child.classList.contains("print-card-footer"));
    return number.left - bounds.left > 16 || bounds.right - rank.right > 16 || bounds.bottom - footer.bottom > 12 ||
      footer.bottom >= bounds.bottom || content.some((child) => child.getBoundingClientRect().bottom > footer.top);
  }).map((card) => card.dataset.cardId));
  expect(footerIssues).toEqual([]);
  const readingIssues = await page.locator(".print-card-reading").evaluateAll((readings) => readings.filter((reading) => {
    const term = reading.querySelector(".print-card-japanese").getBoundingClientRect();
    const phonetic = reading.querySelector(".print-card-pronunciation");
    const footer = reading.closest(".print-card-footer");
    if (!footer) return true;
    const bounds = reading.getBoundingClientRect();
    const card = reading.closest(".print-card").getBoundingClientRect();
    const number = footer.querySelector(".print-card-number").getBoundingClientRect();
    const rank = footer.querySelector(".print-card-rank").getBoundingClientRect();
    if (Math.abs(bounds.bottom - number.bottom) > 1 || Math.abs(bounds.bottom - rank.bottom) > 1) return true;
    if (Math.abs((bounds.left + bounds.right) / 2 - (card.left + card.right) / 2) > 1) return true;
    if (number.right > bounds.left || bounds.right > rank.left) return true;
    if (!phonetic) return false;
    return phonetic.previousElementSibling.className !== "print-card-japanese" || phonetic.getBoundingClientRect().top < term.bottom;
  }).map((reading) => reading.textContent));
  expect(readingIssues).toEqual([]);
  const wrappedReadings = await page.locator(".print-card-reading > *").evaluateAll((lines) => lines.filter((line) => {
    const range = document.createRange();
    range.selectNodeContents(line);
    const rects = [...range.getClientRects()];
    const container = line.parentElement.getBoundingClientRect();
    return rects.length !== 1 || rects.some((rect) => rect.left < container.left - 1 || rect.right > container.right + 1);
  }).map((line) => line.textContent));
  expect(wrappedReadings).toEqual([]);
  const pleaseCard = cards.find((card) => card.japanese === "Onegaishimasu");
  const shortCard = cards.find((card) => card.japanese === "Rei");
  const please = page.locator(`.print-back [data-card-id="${pleaseCard.id}"]`);
  const fittedSize = await please.locator(".print-card-pronunciation").evaluate((line) => Number.parseFloat(getComputedStyle(line).fontSize));
  const shortSize = await page.locator(`.print-back [data-card-id="${shortCard.id}"] .print-card-pronunciation`).evaluate((line) => Number.parseFloat(getComputedStyle(line).fontSize));
  expect(shortSize).toBeCloseTo(10 * 96 / 72, 1);
  expect(fittedSize).toBeLessThan(shortSize);
  await please.screenshot({ path: test.info().outputPath("print-fitted-pronunciation.png") });
  await page.locator(".print-front").nth(5).screenshot({ path: test.info().outputPath("print-large-fronts.png") });
  const measurementCard = cards.find((card) => card.japanese === "Sokuteiki");
  await page.locator(`.print-back [data-card-id="${measurementCard.id}"]`).screenshot({ path: test.info().outputPath("print-vocabulary-footer.png") });
  await page.locator(".print-back").nth(1).screenshot({ path: test.info().outputPath("print-answers.png") });
  const pdf = await page.pdf({ path: test.info().outputPath("flashcards.pdf"), preferCSSPageSize: true });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const document = await loadingTask.promise;
  expect(document.numPages).toBe(52);
  await loadingTask.destroy();
});

test("flashcards support rank, both directions, flipping, shuffle, and saved position", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await expect(page.getByRole("region", { name: "Flashcards" })).toBeVisible();
  await expect(page.locator("#cards-position")).toHaveText("1 / 38");
  await expect(page.locator("#cards-text")).toHaveText("Kyotsuke");
  await expect(page.locator("#cards-language")).toHaveText("JAPANESE");
  await expect(page.locator("#cards-source")).toBeHidden();
  await expect(page.locator("#cards-answer-pronunciation")).toBeHidden();
  await page.getByRole("button", { name: "Kyotsuke. Show answer" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#cards-face")).toHaveClass(/flipped/);
  await expect(page.locator("#cards-answer")).toHaveText("Attention");
  await expect(page.locator("#cards-answer-japanese")).toHaveText("Kyotsuke");
  await expect(page.locator("#cards-answer-pronunciation")).toBeVisible();
  await expect(page.locator("#cards-source")).toHaveAttribute("href", /#page=7$/);
  await page.getByRole("button", { name: "English to Japanese" }).click();
  await expect(page.locator("#cards-text")).toHaveText("Attention");
  await page.locator("#cards-face").click();
  await expect(page.locator("#cards-answer")).toHaveText("Kyotsuke");
  await expect(page.locator("#cards-answer-pronunciation")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#cards-position")).toHaveText("2 / 38");
  await expect(page.locator("#cards-text")).toHaveText("Bow");
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.locator("#cards-position")).toHaveText("1 / 38");
  await page.getByRole("combobox", { name: "Target rank" }).selectOption("gokyu");
  await expect(page.locator("#cards-position")).toHaveText("1 / 70");
  await page.getByRole("button", { name: "Shuffle", exact: true }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:cards:state")));
  expect(new Set(saved.order).size).toBe(70);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const text = await page.locator("#cards-text").textContent();
  await page.getByRole("button", { name: "Study Guide Ranks & requirements" }).click();
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await expect(page.locator("#cards-text")).toHaveText(text);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await expect(page.locator("#cards-position")).toHaveText("2 / 70");
  await expect(page.locator("#cards-text")).toHaveText(text);
  await expect(page.getByRole("button", { name: "English to Japanese" })).toHaveAttribute("aria-pressed", "true");
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(50);
    expect(await page.evaluate(() => {
      const app = document.querySelector(".app-layout")?.getBoundingClientRect();
      return Boolean(app && app.left >= -0.5 && app.right <= innerWidth + 0.5);
    })).toBeTruthy();
    await page.screenshot({ path: `test-results/${test.info().project.name}-flashcards-${width}.png`, fullPage: true });
  }
});

test("flashcards append newly published questions without resetting the saved card", async ({ page }) => {
  const cards = getFlashcards("rokyu");
  const order = [cards[2].id, cards[0].id];
  await page.addInitScript((order) => localStorage.setItem("wj:cards:state", JSON.stringify({ rank: "rokyu", direction: "japanese", order, index: 1, flipped: true })), order);
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await expect(page.locator("#cards-text")).toHaveText(cards[0].japanese);
  await expect(page.locator("#cards-face")).toHaveClass(/flipped/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:cards:state")));
  expect(saved.order).toEqual([...order, ...cards.filter((card) => !order.includes(card.id)).map((card) => card.id)]);
  expect(saved.index).toBe(1);
});

test("flashcards remove the journey from saved decks without resetting retained cards", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  const cards = getFlashcards("ikkyu");
  const journeyId = "ikkyu:general:18:1:3";
  const oldOrder = [cards[2].id, journeyId, ...cards.filter((card) => card.id !== cards[2].id).map((card) => card.id)];
  const expectedOrder = oldOrder.filter((id) => id !== journeyId);
  for (const index of [4, 1]) {
    await page.evaluate(({ order, index }) => {
      localStorage.setItem("wj:cards:state", JSON.stringify({ rank: "ikkyu", direction: "japanese", order, index, flipped: true }));
    }, { order: oldOrder, index });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
    const expectedIndex = index === 1 ? 1 : index - 1;
    const expectedCard = cards.find((card) => card.id === expectedOrder[expectedIndex]);
    await expect(page.locator("#cards-position")).toHaveText(`${expectedIndex + 1} / 201`);
    await expect(page.locator("#cards-text")).toHaveText(expectedCard.japanese);
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:cards:state")));
    expect(state.order).toEqual(expectedOrder);
    expect(state.flipped).toBe(index !== 1);
  }
  await page.evaluate(() => { window.print = () => {}; });
  await page.getByRole("button", { name: "Print flashcards" }).click();
  await expect(page.locator(`.print-card[data-card-id="${journeyId}"]`)).toHaveCount(0);
  await expect(page.locator(".print-front article")).toHaveCount(201);
  await expect(page.locator(".print-back article")).toHaveCount(201);
});

test("flashcards swipe left for next and right for previous without flipping", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  const face = page.locator("#cards-face");
  await face.dispatchEvent("pointerdown", { pointerType: "touch", clientX: 280, clientY: 300 });
  await face.dispatchEvent("pointerup", { pointerType: "touch", clientX: 180, clientY: 302 });
  await expect(page.locator("#cards-position")).toHaveText("2 / 38");
  await expect(face).not.toHaveClass(/flipped/);
  await face.dispatchEvent("pointerdown", { pointerType: "touch", clientX: 180, clientY: 300 });
  await face.dispatchEvent("pointerup", { pointerType: "touch", clientX: 280, clientY: 302 });
  await expect(page.locator("#cards-position")).toHaveText("1 / 38");
  await expect(face).not.toHaveClass(/flipped/);
});

test("flashcards print a mirrored Japanese-front and English-back duplex layout", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await page.evaluate(() => { window.print = () => { window.__flashcardsPrinted = true; }; });
  await expect(page.getByRole("button", { name: "Print flashcards" })).toBeVisible();
  await page.getByRole("button", { name: "Print flashcards" }).click();
  expect(await page.evaluate(() => window.__flashcardsPrinted)).toBeTruthy();
  await expect(page.locator(".print-sheet")).toHaveCount(10);
  await expect(page.locator(".print-front")).toHaveCount(5);
  await expect(page.locator(".print-back")).toHaveCount(5);
  await expect(page.locator(".print-sheet").nth(0)).toHaveClass(/print-front/);
  await expect(page.locator(".print-sheet").nth(1)).toHaveClass(/print-back/);
  await expect(page.locator(".print-sheet").nth(2)).toHaveClass(/print-front/);
  await expect(page.locator(".print-front").first().locator(".print-card:not(.print-card-spacer)")).toHaveCount(8);
  await expect(page.locator(".print-back").first().locator(".print-card-language").first()).toHaveText("ANSWER");
  await expect(page.locator(".print-front").first().locator(".print-card-pronunciation")).toHaveCount(0);
  await expect(page.locator(".print-back").first().locator(".print-card-pronunciation").first()).toBeAttached();
  await expect(page.locator(".print-back").first().locator(".print-card-japanese").first()).not.toBeEmpty();
  await expect(page.locator(".print-back").first().locator(".print-card-rank").first()).toHaveText("Rokyu");
});

test("flashcard reset is confirmed and preserves missed-question history", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  const missed = testQuestionBank.find((question) => question.answer === "Kyotsuke").id;
  await page.evaluate((id) => localStorage.setItem("wj:test:missed", JSON.stringify([id])), missed);
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await page.getByRole("combobox", { name: "Target rank" }).selectOption("sankyu");
  await page.getByRole("button", { name: "Reset Flashcards" }).click();
  const dialog = page.getByRole("dialog", { name: "Reset Flashcards?" });
  await expect(dialog).toContainText("saved direction, order, and position");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("#cards-position")).toHaveText("1 / 142");
  await page.getByRole("button", { name: "Reset Flashcards" }).click();
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#cards-position")).toHaveText("1 / 38");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:missed")))).toEqual([missed]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Flashcards All practice-test questions" }).click();
  await expect(page.locator("#cards-position")).toHaveText("1 / 38");
});

test("missed history ignores unknown and retired questions and respects rank/category boundaries", () => {
  const low = testQuestionBank.find((question) => question.answer === "Kyotsuke");
  const high = testQuestionBank.find((question) => question.rank === "sankyu" && question.category === "general" && question.hasAnswer);
  let history = updateMissed([], low.id, "review");
  history = updateMissed(history, high.id, "review");
  expect(sanitizeMissed([low.id, low.id, "missing", null])).toEqual([low.id]);
  expect(getMissedQuestions(history, "gokyu").map((question) => question.id)).toEqual([low.id]);
  expect(getMissedQuestions(history, "sankyu", ["general"]).map((question) => question.id)).toEqual([high.id]);
  expect(updateMissed(history, "ikkyu:general:18:1:3", "review")).toEqual(history);
  expect(updateMissed(history, low.id, "correct")).toEqual([high.id]);
});

test("missed questions persist across attempts and leave review after a correct answer", async ({ page }) => {
  const vocabulary = testQuestionBank.find((question) => question.answer === "Kyotsuke");
  await seedQuestions(page, [vocabulary.id]);
  await page.getByRole("textbox", { name: "Your answer" }).fill("wrong");
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:missed")))).toEqual([vocabulary.id]);
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await page.getByRole("button", { name: "New test", exact: true }).click();
  await page.getByRole("combobox", { name: "Target rank" }).selectOption("gokyu");
  await expect(page.locator("#test-review-count")).toHaveText("1 missed question available");
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-review-count")).toHaveText("1 missed question available");
  await page.getByRole("button", { name: "Review missed questions" }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 1");
  await expect(page.locator("#test-question-prompt")).toHaveText(vocabulary.prompt);
  const radio = page.getByRole("radio", { name: vocabulary.answer, exact: true });
  await radio.check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:missed")))).toEqual([]);
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await page.getByRole("button", { name: "New test", exact: true }).click();
  await expect(page.getByRole("button", { name: "Review missed questions" })).toBeDisabled();
});

test("manual rating changes update missed history without including unassessed questions", async ({ page }) => {
  const question = testQuestionBank.find((entry) => entry.answer === "Kyotsuke");
  await seedQuestions(page, [question.id]);
  await page.getByRole("textbox", { name: "Your answer" }).fill("wrong");
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:missed")))).toEqual([]);
  await page.getByRole("button", { name: "Needs review", exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:missed")))).toEqual([question.id]);
});

test("incorrect selections show source-backed explanations and an honest fallback", async ({
  page,
}) => {
  const founder = testQuestionBank.find(
    (question) => question.answer === "Jigoro Kano",
  );
  const uniform = testQuestionBank.find(
    (question) => question.answer === "Obi",
  );
  const year = testQuestionBank.find((question) => question.answer === "1882");
  expect(getChoiceExplanation("Yoshitsugu Yamishita", founder.id)).toEqual({
    text: "The guide lists this person as one of the Four Heavenly Lords of Judo.",
    page: 12,
  });
  expect(getChoiceExplanation("Uwagi", uniform.id)).toEqual({
    text: "The guide defines this as: Judo Uniform Jacket.",
    prefix: "The guide defines this as: ",
    value: "Judo Uniform Jacket",
    page: 13,
  });
  const randori = testQuestionBank.find((question) => question.answer === "Randori");
  expect(getChoiceExplanation("Shumatsu Undo", randori.id)).toMatchObject({
    value: "Cool-down Exercises in Judo",
    page: 13,
  });
  expect(getChoiceExplanation("1984", year.id)).toBeNull();
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.addInitScript(
    ({ founderId, uniformId, yearId }) => {
      if (!localStorage.getItem("wj:test:session"))
        localStorage.setItem(
          "wj:test:session",
          JSON.stringify({
            config: {
              rank: "sankyu",
              categories: ["general", "vocabulary"],
              count: "all",
            },
            questionIds: [founderId, uniformId, yearId],
            answers: {},
            index: 0,
            stage: "active",
            choiceSets: {
              [founderId]: [
                "Jigoro Kano",
                "Yoshitsugu Yamishita",
                "Shiro Saigo",
                "Kyuzo Mifune",
              ],
              [uniformId]: ["Obi", "Uwagi", "Zubon", "Sode"],
              [yearId]: ["1882", "1964", "1984", "1992"],
            },
          }),
        );
    },
    { founderId: founder.id, uniformId: uniform.id, yearId: year.id },
  );
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await openTest(page);
  if (test.info().project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 900 });
  await expect(page.locator("#test-choice-explanations")).toBeHidden();
  await page
    .getByRole("radio", { name: "Yoshitsugu Yamishita", exact: true })
    .check();
  await expect(page.locator("#test-choice-explanations")).toBeHidden();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  const box = page.getByRole("region", { name: "About your selection" });
  await expect(box).toBeVisible();
  await expect(page.locator("#test-answer")).toHaveCSS("font-weight", "700");
  await expect(box).toHaveCSS("background-color", "rgb(255, 247, 223)");
  await expect(box).toHaveCSS("border-left-color", "rgb(174, 122, 22)");
  await expect(page.locator("#test-answer-panel")).toHaveCSS("background-color", "rgb(237, 242, 248)");
  await expect(
    box.getByRole("heading", { name: "Yoshitsugu Yamishita" }),
  ).toBeVisible();
  await expect(box).toContainText("one of the Four Heavenly Lords of Judo");
  await expect(
    box.getByRole("link", { name: "Student Guide - PDF page 12" }),
  ).toHaveAttribute("href", /#page=12$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-choice-explanation.png`,
    fullPage: true,
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(
    page.getByRole("region", { name: "About your selection" }),
  ).toContainText("Yoshitsugu Yamishita");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(box).toBeHidden();
  await page.getByRole("radio", { name: "Uwagi", exact: true }).check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(box).toContainText("Judo Uniform Jacket");
  await expect(box.locator("p strong")).toHaveText("Judo Uniform Jacket");
  await expect(box.locator("p strong")).toHaveCSS("font-weight", "700");
  await expect(box.locator("p").first()).toHaveCSS("font-weight", "400");
  await page.screenshot({ path: `test-results/${test.info().project.name}-bold-definition.png`, fullPage: true });
  await expect(
    box.getByRole("link", { name: "Student Guide - PDF page 13" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("radio", { name: "1984", exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(box).toContainText(
    "No explanation for this selection is available in the study guide.",
  );
  await expect(box.getByRole("link")).toHaveCount(0);
});

test("multi-select explanations cover each wrong selection and stay hidden for a correct set", async ({
  page,
}) => {
  const question = testQuestionBank.find(
    (entry) => entry.prompt === "Name the Four Heavenly Lords of Judo.",
  );
  const correct = getMultiSelectAnswers(question);
  await seedQuestions(page, [question.id], "yonkyu", true);
  const options = await page
    .locator("#test-choices input")
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  const wrong = options
    .filter((option) => !correct.includes(option))
    .slice(0, 2);
  for (const name of [...correct.slice(0, 2), ...wrong])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  const box = page.getByRole("region", { name: "About your selection" });
  await expect(box.locator(".test-choice-explanation")).toHaveCount(2);
  for (const name of wrong)
    await expect(box.getByRole("heading", { name, exact: true })).toBeVisible();
  for (const name of correct)
    await expect(box.getByRole("heading", { name, exact: true })).toHaveCount(
      0,
    );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  await expect(page.locator("#test-choice-explanations")).toBeHidden();
  for (const name of correct)
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-choice-explanations")).toBeHidden();
});

test("vocabulary terms stand out without changing general-information headings or overflowing mobile", async ({
  page,
}) => {
  const short = testQuestionBank.find((question) =>
    question.prompt.endsWith(": No"),
  );
  const long = testQuestionBank.find(
    (question) => question.answer === "Happo No Kuzushi",
  );
  const general = testQuestionBank.find(
    (question) => question.answer === "Jigoro Kano",
  );
  await seedQuestions(page, [short.id, long.id, general.id], "yonkyu", true);
  if (test.info().project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 900 });
  await expect(page.locator(".test-question-term")).toHaveText("No");
  await expect(page.locator(".test-question-term")).toHaveCSS(
    "font-weight",
    "750",
  );
  await expect(page.locator(".test-question-term")).toHaveCSS(
    "font-style",
    "italic",
  );
  await expect(page.locator(".test-question-term")).toHaveCSS(
    "color",
    "rgb(160, 19, 53)",
  );
  await expect(page.locator(".test-question-instruction")).toHaveCSS(
    "font-weight",
    "400",
  );
  await expect(page.locator("#test-question-prompt")).toHaveText(short.prompt);
  await page.screenshot({
    path: `test-results/${test.info().project.name}-vocabulary-emphasis.png`,
    fullPage: true,
  });
  await page.getByRole("radio", { name: short.answer, exact: true }).check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#test-question-prompt")).toHaveText(long.prompt);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("radio", { name: long.answer, exact: true }).check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#test-question-prompt")).toHaveText(
    general.prompt,
  );
  await expect(page.locator(".test-question-term")).toHaveCount(0);
});

test("Four Heavenly Lords checkboxes require exactly all source names without extras", async ({
  page,
}) => {
  const question = testQuestionBank.find(
    (entry) => entry.prompt === "Name the Four Heavenly Lords of Judo.",
  );
  const correct = getMultiSelectAnswers(question);
  expect(correct).toEqual([
    "Shiro Saigo",
    "Tsunejiro Tomita",
    "Sakujiro Yokoyama",
    "Yoshitsugu Yamishita",
  ]);
  expect(gradeMultiSelect(question, correct.slice(0, 3)).rating).toBe("review");
  expect(gradeMultiSelect(question, [...correct, "Jigoro Kano"]).rating).toBe(
    "review",
  );
  expect(
    gradeMultiSelect(question, [correct[0], correct[0], correct[1], correct[2]])
      .rating,
  ).toBe("review");
  expect(gradeMultiSelect(question, [...correct].reverse()).rating).toBe(
    "correct",
  );
  const orders = new Set();
  for (let index = 0; index < 20; index++) {
    const choices = createQuestionChoices(question);
    expect(choices).toHaveLength(7);
    expect(validQuestionChoices(question, choices)).toBeTruthy();
    expect(gradeMultiSelect(question, choices).rating).toBe("review");
    orders.add(choices.join(","));
  }
  expect(orders.size).toBeGreaterThan(1);
  await seedQuestions(page, [question.id], "yonkyu");
  await expect(
    page.getByRole("group", { name: "Select 4 names" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(7);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeHidden();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Select an answer before continuing.",
  );
  const order = await page
    .locator("#test-choices input")
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  const wrong = order.find((name) => !correct.includes(name));
  for (const name of [...correct.slice(0, 3), wrong])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  expect(
    await page
      .locator("#test-choices input")
      .evaluateAll((inputs) => inputs.map((input) => input.value)),
  ).toEqual(order);
  await expect(page.locator("#test-choices input:checked")).toHaveCount(4);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Incorrect - select all four correct names, with no extras.",
  );
  const answeredChoice = page.locator('.test-choice[data-result="correct"]').first();
  await expect(answeredChoice.locator(".test-choice-status")).not.toHaveText("");
  await expect(answeredChoice.locator(".test-choice-letter")).toBeVisible();
  await expect(answeredChoice.locator(".test-choice-body > span")).toBeVisible();
  await expect(answeredChoice).toHaveCSS("align-content", "start");
  await expect(page.locator('.test-choice[data-result="correct"]')).toHaveCount(
    4,
  );
  await expect(page.locator('.test-choice[data-result="review"]')).toHaveCount(
    1,
  );
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-four-lords-checkboxes.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("0%");
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  for (const name of correct)
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected all four names.",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected all four names.",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("ordered rank and number questions retain selection order, grade it, and support retry", async ({
  page,
}) => {
  const expected = [
    [
      "rokyu:general:8:0:6",
      [
        "Ichi",
        "Ni",
        "San",
        "Shi",
        "Go",
        "Roku",
        "Shichi",
        "Hachi",
        "Kyu",
        "Jyu",
      ],
    ],
    [
      "sankyu:general:14:1:4",
      [
        "Ikkyu - 1st Degree Brown",
        "Nikyu - 2nd Degree Brown",
        "Sankyu - 3rd Degree Brown",
        "Yonkyu - Green",
        "Gokyu - Orange",
        "Rokyu - Yellow",
      ],
    ],
    [
      "ikkyu:general:18:1:1",
      [
        "Ju Ichi",
        "Ju Ni",
        "Ju San",
        "Ju Shi",
        "Ju Go",
        "Ju Roku",
        "Ju Shichi",
        "Ju Hachi",
        "Ju Kyu",
        "Niju",
      ],
    ],
  ];
  for (const [id, sequence] of expected) {
    const question = testQuestionBank.find((item) => item.id === id);
    expect(getMultiSelectDefinition(question).answers).toEqual(sequence);
    expect(gradeMultiSelect(question, sequence).rating).toBe("correct");
    expect(gradeMultiSelect(question, [...sequence].reverse()).rating).toBe(
      "review",
    );
    expect(gradeMultiSelect(question, sequence.slice(1)).rating).toBe("review");
    expect(
      gradeMultiSelect(question, [...sequence.slice(0, -1), sequence[0]])
        .rating,
    ).toBe("review");
  }
  await seedQuestions(
    page,
    expected.map(([id]) => id),
    "ikkyu",
    true,
  );
  if (test.info().project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 900 });
  const first = expected[0][1];
  await expect(
    page.getByRole("group", { name: "Select 10 numbers in order" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(10);
  await page.getByRole("checkbox", { name: first[1], exact: true }).check();
  await page.getByRole("checkbox", { name: first[0], exact: true }).check();
  await expect(page.locator("#test-selection-order")).toHaveText(
    "Selected order: 1. Ni; 2. Ichi",
  );
  await page.getByRole("checkbox", { name: first[1], exact: true }).uncheck();
  await expect(page.locator("#test-selection-order")).toHaveText(
    "Selected order: 1. Ichi",
  );
  await page.getByRole("checkbox", { name: first[1], exact: true }).check();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-selection-order")).toHaveText(
    "Selected order: 1. Ichi; 2. Ni",
  );
  for (const name of first.slice(2))
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected every item in order.",
  );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const ranks = expected[1][1];
  await expect(
    page.getByRole("group", { name: "Select 6 ranks in order" }),
  ).toBeVisible();
  for (const rank of [...ranks].reverse())
    await page.getByRole("checkbox", { name: rank, exact: true }).check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Incorrect - select every item in the requested order.",
  );
  await expect(page.locator('.test-choice[data-result="review"]')).toHaveCount(
    6,
  );
  await expect(page.locator("#test-selection-order")).toContainText(
    "1. Rokyu - Yellow",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-ordered-practice.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  for (const name of expected[2][1])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected every item in order.",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("67%");
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  for (const rank of ranks)
    await page.getByRole("checkbox", { name: rank, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected every item in order.",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("existing written drafts remain written while untouched ordered questions upgrade", async ({
  page,
}) => {
  const first = "rokyu:general:8:0:6";
  const second = "sankyu:general:14:1:4";
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.addInitScript(
    ({ firstId, secondId }) =>
      localStorage.setItem(
        "wj:test:session",
        JSON.stringify({
          config: {
            rank: "sankyu",
            categories: ["general"],
            count: "all",
            format: "mixed",
          },
          questionIds: [firstId, secondId],
          answers: {
            [firstId]: { text: "Ichi, Ni", revealed: false, rating: null },
          },
          index: 0,
          stage: "active",
        }),
      ),
    { firstId: first, secondId: second },
  );
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(
    "Ichi, Ni",
  );
  await page
    .getByRole("textbox", { name: "Your answer" })
    .fill("Ichi, Ni, San, Shi, Go, Roku, Shichi, Hachi, Kyu, Jyu");
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Select 6 ranks in order" }),
  ).toBeVisible();
});

test("list definitions cover source lists while demonstrations stay written", () => {
  const lists = testQuestionBank.filter((question) =>
    getMultiSelectDefinition(question),
  );
  expect(lists).toHaveLength(18);
  for (const question of lists) {
    const definition = getMultiSelectDefinition(question);
    const choices = createQuestionChoices(question);
    expect(validQuestionChoices(question, choices)).toBeTruthy();
    expect(choices).toHaveLength(
      definition.answers.length + Math.min(3, definition.distractors.length),
    );
    expect(
      gradeMultiSelect(question, definition.answers.slice(0, definition.count))
        .rating,
    ).toBe("correct");
    expect(
      gradeMultiSelect(
        question,
        definition.answers.slice(0, definition.count - 1),
      ).rating,
    ).toBe("review");
    expect(
      gradeMultiSelect(
        question,
        definition.ordered ? [...definition.answers].reverse() : choices,
      ).rating,
    ).toBe("review");
  }
  for (const question of testQuestionBank.filter(
    (entry) => entry.prompt.startsWith("Be able to demonstrate"),
  )) {
    expect(getMultiSelectDefinition(question)).toBeNull();
    expect(createQuestionChoices(question)).toEqual([]);
  }
  const source = studySections
    .find((section) => section.id === "sankyu")
    .pages.find((page) => page.number === 14)
    .blocks.find((block) => block.questions)
    .questions.find(
      ([, prompt]) => prompt === "List three American Olympic Medalist.",
    );
  expect(source[2]).toBe("1.\n2.\n3.");
});

test("American Olympic medalists accept any three verified names, not an arbitrary fixed trio", async ({
  page,
}) => {
  const question = testQuestionBank.find(
    (entry) => entry.id === "sankyu:general:14:1:1",
  );
  const definition = getMultiSelectDefinition(question);
  expect(definition.count).toBe(3);
  expect(definition.answers).toHaveLength(4);
  expect(question.supplemental).toBeTruthy();
  expect(question.references).toHaveLength(4);
  expect(
    gradeMultiSelect(question, [
      "Kayla Harrison",
      "Travis Stevens",
      "Ronda Rousey",
    ]).rating,
  ).toBe("correct");
  expect(
    gradeMultiSelect(question, [
      "Kayla Harrison",
      "Marti Malloy",
      "Ronda Rousey",
    ]).rating,
  ).toBe("correct");
  expect(gradeMultiSelect(question, definition.answers).rating).toBe("review");
  await seedQuestions(page, [question.id], "sankyu");
  await expect(
    page.getByRole("group", { name: "Select 3 names" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(7);
  const order = await page
    .locator("#test-choices input")
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  const wrong = order.find((name) => !definition.answers.includes(name));
  for (const name of ["Kayla Harrison", "Travis Stevens", wrong])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "review",
  );
  await expect(page.locator("#test-answer-title")).toHaveText(
    "Verified reference examples",
  );
  await expect(page.locator("#test-choices")).toContainText(
    "Also a valid answer",
  );
  await expect(page.locator("#test-source-note")).toContainText(
    "guide leaves this answer blank",
  );
  await expect(
    page.getByRole("link", { name: "Team USA - Kayla Harrison" }),
  ).toHaveAttribute("href", "https://www.teamusa.com/profiles/kayla-harrison");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-olympic-checkboxes.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("0%");
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  for (const name of ["Kayla Harrison", "Marti Malloy", "Ronda Rousey"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-choices input:checked")).toHaveCount(3);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - you selected three valid names.",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("technique-list checkboxes use the appropriate two, three, and five answer counts", async ({
  page,
}) => {
  const ids = [
    "rokyu:general:8:0:5",
    "gokyu:general:10:0:0",
    "sankyu:general:14:1:3",
  ];
  await seedQuestions(page, ids, "sankyu");
  for (const id of ids) {
    const question = testQuestionBank.find((entry) => entry.id === id);
    const definition = getMultiSelectDefinition(question);
    await expect(
      page.getByRole("group", { name: `Select ${definition.count} answers` }),
    ).toBeVisible();
    for (const answer of definition.answers)
      await page.getByRole("checkbox", { name: answer, exact: true }).check();
    await page.locator("#test-next").click();
    await expect(page.locator("#test-active")).toHaveAttribute(
      "data-result",
      "correct",
    );
    await page.locator("#test-next").click();
  }
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("Shintai and Debana use related English-definition choices with correct grading", async ({
  page,
}) => {
  const questions = ["Shintai", "Debana"].map((term) =>
    testQuestionBank.find((question) => question.prompt.endsWith(`: ${term}`)),
  );
  const definitions = new Set([
    "Body movement/locomotion",
    "The instant an opportunity for attack appears",
    "Off Balance",
    "Entry into a Throw",
    "Execution of a Throw",
    "Forms of Gripping an Opponent",
    "Repetitive Attack Practice without Throwing",
    "Repetitive Throwing Practice without Resistance",
  ]);
  for (const question of questions) {
    const choices = createQuestionChoices(question);
    expect(choices).toHaveLength(4);
    expect(choices.every((choice) => definitions.has(choice))).toBeTruthy();
    expect(validQuestionChoices(question, choices)).toBeTruthy();
  }
  await seedQuestions(
    page,
    questions.map((question) => question.id),
    "sankyu",
    true,
  );
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeHidden();
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(page.locator(".test-question-term")).toHaveText("Shintai");
  await page
    .getByRole("radio", { name: questions[0].answer, exact: true })
    .check();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await page.screenshot({
    path: `test-results/${test.info().project.name}-shintai-choice.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".test-question-term")).toHaveText("Debana");
  const wrong = await page
    .locator("#test-choices input")
    .evaluateAll(
      (inputs, correct) =>
        inputs.map((input) => input.value).find((value) => value !== correct),
      questions[1].answer,
    );
  await page.getByRole("radio", { name: wrong, exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "review",
  );
  await expect(page.locator("#test-answer")).toHaveText(questions[1].answer);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("multiple-choice distractors are related, unique, varied, and never an accepted alternative answer", () => {
  let seed = 9241;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let multipleChoice = 0;
  for (const question of testQuestionBank) {
    const choices = createQuestionChoices(question, random);
    if (!choices.length) continue;
    multipleChoice++;
    if (getMultiSelectAnswers(question).length) {
      expect(choices).toHaveLength(
        getMultiSelectAnswers(question).length +
          Math.min(3, getMultiSelectDefinition(question).distractors.length),
      );
      expect(validQuestionChoices(question, choices)).toBeTruthy();
      continue;
    }
    expect(choices).toHaveLength(4);
    expect(validQuestionChoices(question, choices)).toBeTruthy();
    expect(
      choices.filter(
        (choice) => checkPracticeAnswer(question, choice).rating === "correct",
      ),
    ).toHaveLength(1);
  }
  expect(multipleChoice).toBe(191);
  const obi = testQuestionBank.find((question) => question.answer === "Obi");
  const positions = new Set();
  const distractors = new Set();
  for (let index = 0; index < 100; index++) {
    const choices = createQuestionChoices(obi, random);
    expect(
      choices.every((choice) =>
        ["Obi", "Uwagi", "Zubon", "Sode", "Eri"].includes(choice),
      ),
    ).toBeTruthy();
    positions.add(choices.indexOf("Obi"));
    distractors.add(
      choices
        .filter((choice) => choice !== "Obi")
        .sort((left, right) => left.localeCompare(right))
        .join(","),
    );
  }
  expect(positions.size).toBe(4);
  expect(distractors.size).toBe(4);
  const corners = testQuestionBank.find(
    (question) => question.answer === "Shiho",
  );
  expect(createQuestionChoices(corners, random)).not.toContain("Yoko or Shiho");
  expect(validQuestionChoices(obi, ["Obi", "Obi", "Uke", "Tori"])).toBeFalsy();
  expect(
    createQuestionChoices(
      testQuestionBank.find((question) =>
        question.prompt.startsWith("What is the ultimate goal of Judo"),
      ),
    ),
  ).toEqual([]);
  expect(
    createQuestionChoices(
      unscoredQuestion,
    ),
  ).toEqual([]);
});

test("uniform multiple choice persists choices and selection, grades colors, and falls back to written lists", async ({
  page,
}) => {
  const uniform = testQuestionBank.find(
    (question) => question.answer === "Obi",
  );
  const written = testQuestionBank.find((question) =>
    question.prompt.startsWith("What is the ultimate goal of Judo"),
  );
  await seedQuestions(page, [uniform.id, written.id], "sankyu", true);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeHidden();
  await expect(page.getByRole("radio")).toHaveCount(4);
  const values = await page
    .locator("#test-choices input")
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  expect(
    values.every((value) =>
      ["Obi", "Uwagi", "Zubon", "Sode", "Eri"].includes(value),
    ),
  ).toBeTruthy();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Select an answer before continuing.",
  );
  const wrong = values.find((value) => value !== "Obi");
  await page.getByRole("radio", { name: wrong, exact: true }).check();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  expect(
    await page
      .locator("#test-choices input")
      .evaluateAll((inputs) => inputs.map((input) => input.value)),
  ).toEqual(values);
  await expect(
    page.getByRole("radio", { name: wrong, exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Incorrect - review the guide answer.",
  );
  await expect(page.locator('.test-choice[data-result="review"]')).toHaveCSS(
    "background-color",
    "rgb(255, 241, 240)",
  );
  await expect(page.locator('.test-choice[data-result="correct"]')).toHaveCSS(
    "background-color",
    "rgb(239, 250, 242)",
  );
  await expect(page.getByRole("radio").first()).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Got it", exact: true }),
  ).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-multiple-choice.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Your answer" }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Your answer" }).fill(written.answer);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("50%");
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  await page.getByRole("radio", { name: "Obi", exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toContainText("Correct");
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("new tests default to mixed choices while keeping all cumulative questions and allowing written recall", async ({
  page,
}) => {
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(
    page.getByRole("combobox", { name: "Answer format" }),
  ).toHaveValue("mixed");
  await page
    .getByRole("combobox", { name: "Target rank" })
    .selectOption("sankyu");
  await page.getByRole("button", { name: "Start test", exact: true }).click();
  const session = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("wj:test:session")),
  );
  expect(session.questionIds).toHaveLength(142);
  const eligible = getQuestionPool("sankyu").filter(
    (question) => createQuestionChoices(question).length,
  );
  expect(
    Object.keys(session.choiceSets).sort((left, right) =>
      left.localeCompare(right),
    ),
  ).toEqual(
    eligible
      .map((question) => question.id)
      .sort((left, right) => left.localeCompare(right)),
  );
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  await page.getByRole("button", { name: "Retake test", exact: true }).click();
  const retake = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("wj:test:session")),
  );
  expect(retake.choiceSets).not.toEqual(session.choiceSets);
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  await page.getByRole("button", { name: "New test", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Answer format" })
    .selectOption("written");
  await page.getByRole("button", { name: "Start test", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Your answer" }),
  ).toBeVisible();
  const writtenAnswer = page.getByRole("textbox", { name: "Your answer" });
  await expect(writtenAnswer).toHaveAttribute("autocorrect", "off");
  await expect(writtenAnswer).toHaveAttribute("autocapitalize", "none");
  await expect(writtenAnswer).toHaveAttribute("autocomplete", "off");
  await expect(writtenAnswer).toHaveAttribute("spellcheck", "false");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("wj:test:session")).choiceSets,
    ),
  ).toEqual({});
});

test("ultimate goal accepts equivalent wording without optional qualifiers", async ({
  page,
}) => {
  const question = testQuestionBank.find(
    (entry) =>
      entry.prompt ===
      "What is the ultimate goal of Judo as defined by Dr. Kano?",
  );
  const response = "the harmonious development and perfection of character";
  for (const valid of [
    response,
    question.answer,
    "Harmonious development and eventual perfection of character.",
    "The harmonious development and perfection of the human character.",
  ])
    expect(checkPracticeAnswer(question, valid).rating).toBe("correct");
  for (const invalid of [
    "development and perfection of character",
    "harmonious development of character",
    "harmonious development and perfection",
    "not the harmonious development and perfection of character",
    "winning judo competitions",
    "",
  ])
    expect(checkPracticeAnswer(question, invalid).rating).toBe("review");
  await seedQuestions(page, [question.id], "yonkyu");
  await page.getByRole("textbox", { name: "Your answer" }).fill(response);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await expect(page.locator("#test-response")).toHaveCSS(
    "background-color",
    "rgb(239, 250, 242)",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("rank names in highest-to-lowest order count without belt descriptions", async ({
  page,
}) => {
  const question = testQuestionBank.find(
    (entry) =>
      entry.prompt ===
      "Name the six Kyu ranks and belts from highest to lowest.",
  );
  const response = "ikkyu, nikyu, sankyu, yonkyu, gokyu, rokyu";
  expect(checkPracticeAnswer(question, response).rating).toBe("correct");
  expect(checkPracticeAnswer(question, question.answer).rating).toBe("correct");
  for (const invalid of [
    "rokyu, gokyu, yonkyu, sankyu, nikyu, ikkyu",
    "ikkyu, nikyu, sankyu, gokyu, yonkyu, rokyu",
    "ikkyu, nikyu, sankyu, yonkyu, gokyu",
    "ikkyu, nikyu, sankyu, yonkyu, gokyu, gokyu",
    `${response}, shodan`,
  ]) {
    expect(checkPracticeAnswer(question, invalid).rating).toBe("review");
  }
  await seedQuestions(page, [question.id], "sankyu", false, "written");
  await page.getByRole("textbox", { name: "Your answer" }).fill(response);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await expect(page.locator("#test-response")).toHaveCSS(
    "background-color",
    "rgb(239, 250, 242)",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("left and right gain multiple choice in mixed tests and preserve choices across reloads", async ({ page }) => {
  const directions = ["Hidari", "Migi"].map((answer) => testQuestionBank.find((question) => question.category === "vocabulary" && question.answer === answer));
  for (const question of directions) {
    const choices = createQuestionChoices(question);
    expect(new Set(choices)).toEqual(new Set(["Hidari", "Migi", "Soto", "Uchi"]));
    expect(validQuestionChoices(question, choices)).toBe(true);
    expect(choices.filter((choice) => checkPracticeAnswer(question, choice).rating === "correct")).toEqual([question.answer]);
  }
  await seedQuestions(page, directions.map((question) => question.id));
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeHidden();
  await page.getByRole("radio", { name: "Migi", exact: true }).check();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:session")));
  expect(Object.keys(saved.choiceSets)).toEqual(directions.map((question) => question.id));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.getByRole("radio", { name: "Migi", exact: true })).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:session")).choiceSets)).toEqual(saved.choiceSets);
  await page.getByRole("button", { name: "Next question", exact: true }).click();
  await expect(page.locator("#test-feedback")).toContainText("Incorrect");
  await expect(page.locator('.test-choice[data-result="correct"]')).toContainText("Hidari");
  await expect(page.locator("#test-source-note")).toContainText("source reverses");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#test-question-prompt")).toHaveText(directions[1].prompt);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.getByRole("radio", { name: "Migi", exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toContainText("Correct");
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("50%");
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  await expect(page.locator("#test-question-prompt")).toHaveText(directions[0].prompt);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.getByRole("radio", { name: "Hidari", exact: true }).check();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toContainText("Correct");
});

test("direction multiple choice preserves written drafts, revealed answers and written-only tests", async ({ page }) => {
  const directions = ["Hidari", "Migi"].map((answer) => testQuestionBank.find((question) => question.category === "vocabulary" && question.answer === answer));
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  for (const scenario of [
    { format: "mixed", text: "My draft", revealed: false, rating: null },
    { format: "mixed", text: "", revealed: true, rating: "review" },
    { format: "written", text: "", revealed: false, rating: null },
  ]) {
    await page.evaluate(({ ids, scenario }) => localStorage.setItem("wj:test:session", JSON.stringify({
      config: { rank: "rokyu", categories: ["vocabulary"], count: "all", format: scenario.format },
      questionIds: ids,
      answers: { [ids[0]]: { text: scenario.text, revealed: scenario.revealed, rating: scenario.rating } },
      index: 0,
      stage: "active",
    })), { ids: directions.map((question) => question.id), scenario });
    await page.reload({ waitUntil: "domcontentloaded" });
    await openTest(page);
    await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(scenario.text);
    await expect(page.getByRole("radio")).toHaveCount(0);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:session")));
    expect(saved.answers[directions[0].id].rating).toBe(scenario.rating);
    expect(saved.choiceSets[directions[0].id]).toBeUndefined();
    if (scenario.format === "mixed") expect(saved.choiceSets[directions[1].id]).toHaveLength(4);
    else expect(saved.choiceSets).toEqual({});
  }
});

test("left and right use the corrected Japanese terms in the guide and written practice test", async ({
  page,
}) => {
  const left = testQuestionBank.find(
    (question) => question.prompt === "Complete the vocabulary pair: Left",
  );
  const right = testQuestionBank.find(
    (question) => question.prompt === "Complete the vocabulary pair: Right",
  );
  const rows = studySections
    .find((section) => section.id === "rokyu")
    .pages[0].blocks.find((block) => block.heading === "Vocabulary").rows;
  expect(rows).toContainEqual(["Left", "Hidari"]);
  expect(rows).toContainEqual(["Right", "Migi"]);
  expect(left.answer).toBe("Hidari");
  expect(right.answer).toBe("Migi");
  expect(checkPracticeAnswer(left, "hidari").rating).toBe("correct");
  expect(checkPracticeAnswer(left, "migi").rating).toBe("review");
  expect(checkPracticeAnswer(right, "migi").rating).toBe("correct");
  expect(checkPracticeAnswer(right, "hidari").rating).toBe("review");
  await seedQuestions(page, [left.id, right.id], "rokyu", false, "written");
  await page.getByRole("textbox", { name: "Your answer" }).fill("hidari");
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await expect(page.locator("#test-answer")).toHaveText("Hidari");
  await expect(page.locator("#test-source-note")).toContainText(
    "source reverses",
  );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: "Your answer" }).fill("migi");
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await expect(page.locator("#test-answer")).toHaveText("Migi");
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
});

test("restoring auto-checked direction answers regrades them without changing manual ratings", async ({
  page,
}) => {
  const left = testQuestionBank.find(
    (question) => question.prompt === "Complete the vocabulary pair: Left",
  );
  const right = testQuestionBank.find(
    (question) => question.prompt === "Complete the vocabulary pair: Right",
  );
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.addInitScript(
    ({ leftId, rightId }) => {
      if (!localStorage.getItem("wj:test:session"))
        localStorage.setItem(
          "wj:test:session",
          JSON.stringify({
            config: { rank: "rokyu", categories: ["vocabulary"], count: "all" },
            questionIds: [leftId, rightId],
            answers: {
              [leftId]: {
                text: "hidari",
                revealed: true,
                checked: true,
                rating: "review",
              },
              [rightId]: {
                text: "hidari",
                revealed: true,
                checked: true,
                rating: "correct",
              },
            },
            index: 0,
            stage: "active",
          }),
        );
    },
    { leftId: left.id, rightId: right.id },
  );
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "review",
  );
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(
    page.getByRole("button", { name: "Got it", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("answer checks tolerate formatting and explicit aliases but reject wrong and partial answers", () => {
  const check = (answer, response, category = "vocabulary") =>
    checkPracticeAnswer({ answer, category, hasAnswer: true }, response);
  expect(check("Tsugi Ashi", " TSUGI-ASHI! ").rating).toBe("correct");
  expect(check("Goshi or Koshi", "koshi").rating).toBe("correct");
  expect(check("Shime/Jime", "jime").rating).toBe("correct");
  expect(check("Jigoro Kano", "Jigoro Kan\u014d.", "general").rating).toBe(
    "correct",
  );
  expect(check("The Kodokan", "Kodokan", "general").rating).toBe("correct");
  expect(check("1882", "188", "general").rating).toBe("review");
  expect(check("Tori", "Uke").rating).toBe("review");
  expect(check("Tori", "").rating).toBe("review");
  expect(check("Nage Waza / Throwing", "Throwing", "general").rating).toBe(
    "review",
  );
  expect(checkPracticeAnswer({ hasAnswer: false }, "My response").rating).toBe(
    "reviewed",
  );
  for (const question of testQuestionBank.filter((entry) => entry.hasAnswer))
    expect(checkPracticeAnswer(question, question.answer).rating).toBe(
      "correct",
    );
});

test("Next checks answers before advancing and preserves checked feedback across reloads", async ({
  page,
}) => {
  const vocabulary = testQuestionBank.find(
    (question) => question.answer === "Kyotsuke",
  );
  const general = testQuestionBank.find(
    (question) => question.answer === "Jigoro Kano",
  );
  await seedQuestions(page, [vocabulary.id, general.id]);
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "neutral",
  );
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Enter an answer before continuing.",
  );
  await expect(
    page.getByRole("textbox", { name: "Your answer" }),
  ).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 2");
  await page
    .getByRole("textbox", { name: "Your answer" })
    .fill("  KYOTSUKE!  ");
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - your answer matches the guide.",
  );
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 2");
  await expect(page.locator("#test-answer")).toHaveText("Kyotsuke");
  await expect(page.locator("#test-response")).toHaveCSS(
    "background-color",
    "rgb(239, 250, 242)",
  );
  await expect(page.locator("#test-response")).toHaveCSS(
    "border-top-color",
    "rgb(36, 130, 75)",
  );
  await expect(page.locator("#test-feedback")).toHaveCSS(
    "color",
    "rgb(22, 101, 52)",
  );
  await page.screenshot({
    path: `test-results/${test.info().project.name}-answer-correct.png`,
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Got it", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTest(page);
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await expect(page.locator("#test-feedback")).toHaveText(
    "Correct - your answer matches the guide.",
  );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 2 of 2");
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "neutral",
  );
  await page.getByRole("textbox", { name: "Your answer" }).fill("JIGORO KANO.");
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator("#test-feedback")).toContainText("Correct");
  await expect(page.locator("#test-active")).toBeVisible();
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("100%");
  await expect(page.locator("#test-recalled")).toHaveText("2 / 2");
});

test("automatic mismatches enter review and manual overrides remain possible", async ({
  page,
}) => {
  const vocabulary = testQuestionBank.find(
    (question) => question.answer === "Kyotsuke",
  );
  const general = testQuestionBank.find(
    (question) => question.answer === "Jigoro Kano",
  );
  await seedQuestions(page, [vocabulary.id, general.id], "ikkyu");
  await page.getByRole("textbox", { name: "Your answer" }).fill("Uke");
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toContainText("Needs review");
  await expect(page.locator("#test-response")).toHaveCSS(
    "background-color",
    "rgb(255, 241, 240)",
  );
  await expect(page.locator("#test-response")).toHaveCSS(
    "border-top-color",
    "rgb(196, 62, 53)",
  );
  await expect(page.locator("#test-feedback")).toHaveCSS(
    "color",
    "rgb(145, 32, 24)",
  );
  await expect(page.locator("#test-answer")).toHaveText("Kyotsuke");
  await expect(
    page.getByRole("button", { name: "Needs review", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: `test-results/${test.info().project.name}-answer-check.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: "Your answer" }).fill("Kano Jigoro");
  await page
    .getByRole("button", { name: "Check answer", exact: true })
    .click();
  await expect(page.locator("#test-feedback")).toContainText("Needs review");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.locator("#test-feedback")).toHaveText("Recalled");
  await expect(page.locator("#test-active")).toHaveAttribute(
    "data-result",
    "correct",
  );
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page.locator("#test-score")).toHaveText("50%");
  await expect(page.locator("#test-recalled")).toHaveText("1 / 2");
  await expect(page.locator("#test-reflections")).toBeHidden();
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 1");
  await expect(page.locator("#test-question-prompt")).toHaveText(
    vocabulary.prompt,
  );
});

test("each test includes its target rank and every lower rank, never a higher rank", () => {
  const expected = [
    [30, 8],
    [58, 12],
    [84, 19],
    [116, 26],
    [136, 32],
    [166, 35],
  ];
  for (const [index, rank] of testRanks.entries()) {
    const pool = getQuestionPool(rank.id);
    expect([...new Set(pool.map((question) => question.rank))]).toEqual(
      testRanks.slice(0, index + 1).map((entry) => entry.id),
    );
    expect(getQuestionPool(rank.id, ["vocabulary"])).toHaveLength(
      expected[index][0],
    );
    expect(getQuestionPool(rank.id, ["general"])).toHaveLength(
      expected[index][1],
    );
    expect(
      pool.every(
        (question) =>
          question.prompt.trim() && question.page >= 7 && question.page <= 18,
      ),
    ).toBeTruthy();
    expect(new Set(pool.map((question) => question.id)).size).toBe(pool.length);
    expect(
      new Set(
        createTestQuestions({ rank: rank.id, count: "all" }).map(
          (question) => question.id,
        ),
      ),
    ).toEqual(new Set(pool.map((question) => question.id)));
  }
  expect(createTestQuestions({ rank: "gokyu", count: 10 })).toHaveLength(10);
  expect(getQuestionPool("gokyu", [])).toEqual([]);
  expect(() => getQuestionPool("shodan")).toThrow(RangeError);
  expect(() => createTestQuestions({ rank: "rokyu", count: 0 })).toThrow(
    RangeError,
  );
  expect(
    testQuestionBank.find((question) => question.answer === "Randori")
      .sourceNote,
  ).toBe("");
  expect(
    testQuestionBank.find((question) => question.prompt.endsWith(": Left"))
      .sourceNote,
  ).toContain("Migi");
});

test("self-assessment includes unanswered questions in its denominator and excludes open responses", () => {
  const normal = getQuestionPool("rokyu").slice(0, 3);
  const open = unscoredQuestion;
  expect(open.hasAnswer).toBeFalsy();
  expect(open.answer).toBe("");
  expect(checkPracticeAnswer(open, "A personal response").rating).toBe("reviewed");
  const answers = {
    [normal[0].id]: { rating: "correct" },
    [normal[1].id]: { rating: "review" },
    [open.id]: { rating: "reviewed" },
  };
  expect(summarizeTest([...normal, open], answers)).toEqual({
    total: 4,
    correct: 1,
    review: 1,
    unanswered: 1,
    reflection: 1,
    reviewed: 1,
    scored: 3,
    score: 33,
  });
  expect(summarizeTest([open], answers).score).toBeNull();
});

test("Gokyu test covers both ranks, supports review, and retries only missed questions", async ({
  page,
}) => {
  const pdfRequests = [];
  const unexpected = [];
  let navigations = 0;
  page.on("pageerror", (error) => unexpected.push(error.message));
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith(".pdf") && !url.searchParams.has("import"))
      pdfRequests.push(url.href);
  });
  await page.goto("./");
  await openTest(page);
  await expect(
    page.getByRole("button", { name: "Start test", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Target rank" })
    .selectOption("gokyu");
  await expect(page.locator("#test-scope")).toHaveText("Rokyu + Gokyu");
  await expect(page.locator("#test-pool-count")).toHaveText(
    "70 questions available",
  );
  await page
    .getByRole("combobox", { name: "Answer format" })
    .selectOption("written");
  await page.getByRole("button", { name: "Start test", exact: true }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 70");
  const session = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("wj:test:session")),
  );
  expect(session.questionIds).toHaveLength(70);
  expect(
    session.questionIds.every(
      (id) => id.startsWith("rokyu:") || id.startsWith("gokyu:"),
    ),
  ).toBeTruthy();
  const first = session.questionIds[0];
  await page
    .getByRole("textbox", { name: "Your answer" })
    .fill("My recalled answer");
  await expect(page.locator("#test-answer-panel")).toBeHidden();
  await page
    .getByRole("button", { name: "Reveal answer", exact: true })
    .click();
  await expect(page.locator("#test-answer")).toHaveText(
    testQuestionBank.find((question) => question.id === first).answer,
  );
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  await expect(page.locator("#test-position")).toHaveText("Question 2 of 70");
  await page
    .getByRole("button", { name: "Reveal answer", exact: true })
    .click();
  await page.getByRole("button", { name: "Needs review", exact: true }).click();
  await page
    .getByRole("button", { name: "Previous question", exact: true })
    .click();
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(
    "My recalled answer",
  );
  await expect(
    page.getByRole("button", { name: "Got it", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  await expect(
    page.locator("#test-recalled"),
    unexpected.join("\n"),
  ).toHaveText("1 / 70");
  await expect(page.locator("#test-unanswered")).toHaveText("68");
  await expect(page.locator("#test-score")).toHaveText("1%");
  await expect(page.locator("#test-answer-review>li")).toHaveCount(70);
  await page.getByRole("button", { name: "Retry missed questions" }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 69");
  const retry = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("wj:test:session")),
  );
  expect(retry.questionIds).not.toContain(first);
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  await page.getByRole("button", { name: "Retake test", exact: true }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 70");
  expect(pdfRequests).toEqual([]);
  expect(unexpected).toEqual([]);
  expect(navigations).toBe(1);
});

test("category filters and written answers survive workspace changes and reloads", async ({
  page,
}) => {
  await page.goto("./");
  await openTest(page);
  await page
    .getByRole("combobox", { name: "Answer format" })
    .selectOption("written");
  await page
    .getByRole("combobox", { name: "Target rank" })
    .selectOption("gokyu");
  await page
    .getByRole("checkbox", { name: "Vocabulary", exact: true })
    .uncheck();
  await expect(page.locator("#test-pool-count")).toHaveText(
    "12 questions available",
  );
  await page
    .getByRole("checkbox", { name: "General information", exact: true })
    .uncheck();
  await expect(
    page.getByRole("button", { name: "Start test", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "General information", exact: true })
    .check();
  await page
    .getByRole("combobox", { name: "Question count" })
    .selectOption("10");
  await page.getByRole("button", { name: "Start test", exact: true }).click();
  await expect(page.locator("#test-position")).toHaveText("Question 1 of 10");
  await expect(page.locator("#test-question-category")).toHaveText(
    "GENERAL INFORMATION",
  );
  const prompt = await page.locator("#test-question-prompt").textContent();
  await page
    .getByRole("textbox", { name: "Your answer" })
    .fill("Saved answer draft");
  await page.getByRole("button", { name: /Study Guide Ranks/ }).click();
  await openTest(page);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(
    "Saved answer draft",
  );
  await page.reload();
  await openTest(page);
  await expect(page.locator("#test-question-prompt")).toHaveText(prompt);
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(
    "Saved answer draft",
  );
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  await page.getByRole("button", { name: "New test", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Target rank" })).toHaveValue(
    "gokyu",
  );
});

test("saved practice tests drop the journey and preserve answers, choices, position and results", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("./", { waitUntil: "domcontentloaded" });
  const journeyId = "ikkyu:general:18:1:3";
  const kept = ["Jigoro Kano", "1882"].map((answer) => testQuestionBank.find((question) => question.answer === answer));
  const choiceSets = createChoiceSets(kept);
  const answers = Object.fromEntries(kept.map((question) => [question.id, {
    text: question.answer, selected: [question.answer], revealed: true, rating: "correct", checked: true,
  }]));
  const config = { rank: "ikkyu", categories: ["general"], count: "all", format: "mixed" };
  for (const scenario of [{ index: 0, stage: "active" }, { index: 1, stage: "active" }, { index: 2, stage: "active" }, { index: 2, stage: "results" }]) {
    await page.evaluate((session) => localStorage.setItem("wj:test:session", JSON.stringify(session)), {
      config,
      questionIds: [kept[0].id, journeyId, kept[1].id],
      choiceSets,
      answers: { ...answers, [journeyId]: { text: "Personal narrative", revealed: true, rating: "reviewed" } },
      ...scenario,
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await openTest(page);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:session")));
    expect(saved.questionIds).toEqual(kept.map((question) => question.id));
    expect(saved.answers).toEqual(answers);
    expect(saved.choiceSets).toEqual(choiceSets);
    expect(saved.index).toBe(scenario.index === 0 ? 0 : 1);
    expect(saved.stage).toBe(scenario.stage);
    if (scenario.stage === "active") {
      await expect(page.locator("#test-position")).toHaveText(`Question ${saved.index + 1} of 2`);
      await expect(page.locator("#test-question-prompt")).toHaveText(kept[saved.index].prompt);
    } else {
      await expect(page.locator("#test-score")).toHaveText("100%");
      await expect(page.locator("#test-recalled")).toHaveText("2 / 2");
      await expect(page.locator("#test-reflections")).toBeHidden();
    }
  }
  for (const stage of ["active", "results"]) {
    await page.evaluate((session) => localStorage.setItem("wj:test:session", JSON.stringify(session)), {
      config, questionIds: [journeyId], answers: {}, index: 0, stage,
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await openTest(page);
    await expect(page.locator("#test-setup")).toBeVisible();
  }
  await page.getByRole("combobox", { name: "Target rank" }).selectOption("ikkyu");
  await expect(page.locator("#test-pool-count")).toHaveText("201 questions available");
  await page.getByRole("button", { name: "Start test", exact: true }).click();
  const fresh = await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:session")));
  expect(fresh.questionIds).toHaveLength(201);
  expect(fresh.questionIds).not.toContain(journeyId);
  const original = studySections.find((section) => section.id === "ikkyu").pages.flatMap((sourcePage) => sourcePage.blocks.flatMap((block) => block.questions ?? []));
  expect(original.some(([, prompt]) => prompt === "Tell us about your judo journey.")).toBe(true);
});

test("saved sessions cannot introduce questions from a rank above the selected target", async ({
  page,
}) => {
  const higherQuestion = testQuestionBank.find(
    (question) => question.rank === "ikkyu",
  );
  await page.addInitScript(
    (id) =>
      localStorage.setItem(
        "wj:test:session",
        JSON.stringify({
          config: {
            rank: "gokyu",
            categories: ["general", "vocabulary"],
            count: "all",
          },
          questionIds: [id],
          answers: {},
          index: 0,
          stage: "active",
        }),
      ),
    higherQuestion.id,
  );
  await page.goto("./");
  await openTest(page);
  await expect(page.locator("#test-setup")).toBeVisible();
  await expect(page.locator("#test-active")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Start test", exact: true }),
  ).toBeDisabled();
});

test("practice-test setup, questions, and results fit phone, tablet, and desktop", async ({
  page,
}) => {
  await page.goto("./");
  await openTest(page);
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page
      .getByRole("combobox", { name: "Target rank" })
      .selectOption("gokyu");
    await page
      .getByRole("combobox", { name: "Question count" })
      .selectOption("10");
    await page
      .getByRole("combobox", { name: "Answer format" })
      .selectOption("written");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/${test.info().project.name}-test-setup-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Start test", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Your answer" })
      .fill("Practice answer");
    await page
      .getByRole("button", { name: "Reveal answer", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Needs review", exact: true })
      .click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/${test.info().project.name}-test-question-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Finish test", exact: true })
      .click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/${test.info().project.name}-test-results-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "New test", exact: true }).click();
  }
});
