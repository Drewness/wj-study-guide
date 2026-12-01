import { test, expect } from "@playwright/test";
import { promotionPolicy, addCalendarMonths, timeInGrade, numericCheck, practiceSnapshot, additionalRequirements } from "../src/readiness-content.js";
import { getQuestionPool } from "../src/practice-test-content.js";
import { practiceRanks } from "../src/throw-content.js";

test("readiness uses source minimums, calendar months and explicit missing-data states", () => {
  for (const [index, rank] of ["rokyu", "gokyu", "yonkyu", "sankyu", "nikyu", "ikkyu"].entries()) {
    expect(promotionPolicy(rank)).toMatchObject({
      points: [10, 15, 20, 30, 30, 30][index], months: [3, 3, 6, 12, 12, 12][index],
      writtenMinimum: 75, practicalMinimum: 3, classes: 2,
    });
  }
  expect(promotionPolicy("ikkyu").alternateMonths).toBe(18);
  expect(addCalendarMonths("2024-01-31", 1)).toBe("2024-02-29");
  expect(addCalendarMonths("2023-01-31", 1)).toBe("2023-02-28");
  expect(addCalendarMonths("2024-02-29", 12)).toBe("2025-02-28");
  expect(addCalendarMonths("2026-02-30", 3)).toBeNull();
  expect(timeInGrade("2026-08-30", 3, "2026-11-29")).toMatchObject({ status: "pending", remainingDays: 1 });
  expect(timeInGrade("2026-08-30", 3, "2026-11-30")).toMatchObject({ status: "met", date: "2026-11-30" });
  expect(timeInGrade("2026-12-01", 3, "2026-11-30").status).toBe("invalid");
  expect(timeInGrade("", 3).status).toBe("unknown");
  expect(numericCheck("", 10)).toBe("unknown");
  expect(numericCheck("-1", 10)).toBe("invalid");
  expect(numericCheck("101", 75, 100)).toBe("invalid");
  expect(numericCheck("74", 75, 100)).toBe("pending");
  expect(numericCheck("75", 75, 100)).toBe("met");
  expect(additionalRequirements("rokyu").some((group) => group.heading.includes("Ukemi"))).toBe(true);
});

test("practice snapshots distinguish partial, incomplete and full cumulative attempts", () => {
  const pool = getQuestionPool("rokyu");
  const session = { config: { rank: "rokyu", categories: ["vocabulary", "general"], format: "mixed" }, questionIds: pool.map((question) => question.id), answers: {}, stage: "results" };
  session.answers[pool[0].id] = { rating: "correct" };
  const snapshot = practiceSnapshot(session, "2026-11-30T12:00:00Z");
  expect(snapshot).toMatchObject({ total: 38, correct: 1, unanswered: 37, score: 3, fullCoverage: true });
  expect(practiceSnapshot({ ...session, questionIds: [pool[0].id] }, null)).toMatchObject({ score: 100, fullCoverage: false, completedAt: null });
  expect(practiceSnapshot({ ...session, stage: "active" })).toBeNull();
  expect(practiceSnapshot({ ...session, questionIds: ["unknown"] })).toBeNull();
  expect(practiceSnapshot({ ...session, questionIds: [pool[0].id, pool[0].id] })).toBeNull();
});

test("readiness records dates, points and assessments independently and flags conflicting time rules", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.clock.install({ time: new Date("2026-11-30T12:00:00") });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Promotion Readiness", exact: true }).click();
  await expect(page.getByRole("region", { name: "Promotion readiness" })).toBeVisible();
  await expect(page.locator("#readiness-time-check")).toHaveAttribute("data-status", "unknown");
  await expect(page.locator("#readiness-practice-result")).toContainText("No completed practice test");
  await page.getByRole("combobox", { name: "Target rank", exact: true }).selectOption("gokyu");
  for (const [label, value] of [["Last promotion date", "2026-08-30"], ["Points earned since last promotion", "15"], ["Pre-test classes attended", "2"], ["Written exam score (%)", "75"], ["Practical assessment average (out of 4)", "3"]]) {
    await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel(label, { exact: true }).blur();
  }
  await expect(page.locator("#readiness-time-check")).toHaveAttribute("data-status", "met");
  await expect(page.locator("#readiness-time-check")).toContainText("2026-11-30");
  await expect(page.locator("#readiness-summary-title")).toHaveText("Recorded minimums met");
  await expect(page.locator("#readiness-summary-detail")).toContainText("Sensei confirmation is still required");
  await page.getByLabel("Pre-test classes attended", { exact: true }).fill("2.5");
  await page.getByLabel("Pre-test classes attended", { exact: true }).blur();
  await expect(page.locator("#readiness-classes-check")).toHaveAttribute("data-status", "invalid");
  await page.getByLabel("Pre-test classes attended", { exact: true }).fill("2");
  await page.getByLabel("Pre-test classes attended", { exact: true }).blur();
  await page.getByRole("combobox", { name: "Target rank", exact: true }).selectOption("ikkyu");
  await expect(page.locator("#readiness-time-check")).toHaveAttribute("data-status", "confirm");
  await expect(page.locator("#readiness-time-check")).toContainText("18 months");
  await page.getByRole("combobox", { name: "Target rank", exact: true }).selectOption("gokyu");
  await expect(page.getByLabel("Last promotion date", { exact: true })).toHaveValue("2026-08-30");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Promotion Readiness", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Target rank", exact: true })).toHaveValue("gokyu");
  await expect(page.locator("#readiness-summary-title")).toHaveText("Recorded minimums met");
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 1100 });
    expect(await page.locator("#promotion-readiness").evaluate((container) => container.scrollWidth <= container.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`readiness-${width}.png`), fullPage: true });
  }
});

test("readiness retains completed practice scores and aggregates source-rank progress without clearing other tasks", async ({ page }) => {
  const pool = getQuestionPool("rokyu");
  const question = pool[0];
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(({ id, throwId }) => {
    if (localStorage.getItem("readiness-seeded")) return;
    localStorage.setItem("readiness-seeded", "true");
    localStorage.setItem("wj:throws:checks:rokyu", JSON.stringify([throwId]));
    localStorage.setItem("wj:test:session", JSON.stringify({ config: { rank: "rokyu", categories: ["vocabulary"], count: "all", format: "written" }, questionIds: [id], answers: {}, index: 0, stage: "active" }));
  }, { id: question.id, throwId: practiceRanks[0].requirements[0].id });
  await page.goto("./", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /Practice Test Vocabulary/ }).click();
  await page.getByRole("textbox", { name: "Your answer" }).fill(question.answer);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await page.getByRole("button", { name: "New test", exact: true }).click();
  await page.getByRole("button", { name: "Promotion Readiness", exact: true }).click();
  await expect(page.locator("#readiness-practice-result")).toContainText("100%");
  await expect(page.locator("#readiness-practice-result")).toContainText("Partial coverage");
  await expect(page.locator("#readiness-written-check")).toHaveAttribute("data-status", "unknown");
  await expect(page.locator("#readiness-throw-result")).toContainText("1 / 6");
  await page.getByRole("combobox", { name: "Target rank", exact: true }).selectOption("gokyu");
  await expect(page.locator("#readiness-practice-result")).toContainText("No completed practice test");
  await expect(page.locator("#readiness-throw-result")).toContainText("1 / 12");
  const group = page.locator("#readiness-skill-groups details").first();
  await group.locator("summary").click();
  await group.getByRole("checkbox").first().check();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Promotion Readiness", exact: true }).click();
  await page.locator("#readiness-skill-groups summary").first().click();
  await expect(page.locator("#readiness-skill-groups input").first()).toBeChecked();
  await page.getByRole("button", { name: "Reset Promotion Readiness", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#readiness-practice-result")).toContainText("100%");
  await expect(page.locator("#readiness-throw-result")).toContainText("1 / 6");
  await expect(page.locator("#readiness-skills-progress")).toContainText("0 /");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wj:test:latest-results")).rokyu.completedAt)).toBeTruthy();
});