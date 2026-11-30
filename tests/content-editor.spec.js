import { test, expect } from "@playwright/test";
import { createServer } from "vite";
import { mkdtemp, mkdir, writeFile, readFile, copyFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import baseline from "../content/library.json" with { type: "json" };
import { entries, upsertEntry, validateLibrary } from "../tools/content-model.js";
import { createContentApi } from "../scripts/content-editor.mjs";

let directory;
let server;
let url;
const root = fileURLToPath(new URL("..", import.meta.url));

test.beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "wj-content-test-"));
  await mkdir(join(directory, "content"));
  await mkdir(join(directory, "docs"));
  for (const document of baseline.documents) await copyFile(join(root, "docs", document.file), join(directory, "docs", document.file));
  server = await createServer({
    root, configFile: false, cacheDir: join(directory, ".vite"),
    server: { host: "127.0.0.1", port: 0 },
    plugins: [{ name: "isolated-content-api", configureServer(vite) { vite.middlewares.use(createContentApi(directory)); } }],
  });
  await server.listen();
  url = `http://127.0.0.1:${server.httpServer.address().port}`;
});
test.beforeEach(async () => {
  await writeFile(join(directory, "content", "library.json"), JSON.stringify(baseline, null, 2) + "\n");
});
test.afterAll(async () => {
  await server?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("content model validates edits and retains stable IDs across moves and renames", () => {
  const library = structuredClone(baseline);
  expect(validateLibrary(library)).toEqual([]);
  const question = entries(library, "questions").find((entry) => entry.answer === "Jigoro Kano");
  upsertEntry(library, "questions", { ...question, prompt: "Name Judo's founder.", page: 9, settings: { choices: ["Jigoro Kano", "Kyuzo Mifune", "Shiro Saigo", "Keiko Fukuda"] } });
  expect(entries(library, "questions").find((entry) => entry.id === question.id)).toMatchObject({ page: 9, prompt: "Name Judo's founder." });
  const requirement = entries(library, "requirements")[0];
  upsertEntry(library, "requirements", { ...requirement, text: "Updated practice wording" });
  expect(entries(library, "requirements").find((entry) => entry.id === requirement.id).text).toBe("Updated practice wording");
  const technique = entries(library, "throws")[0];
  upsertEntry(library, "throws", { ...technique, name: "Updated throw spelling" });
  expect(entries(library, "throws")[0].id).toBe(technique.id);
  upsertEntry(library, "vocabulary", { id: "vocab-added", rank: "rokyu", sourceId: "guide", page: 7, japanese: "Mae", english: "Front", pronunciation: "MAH-EH", active: true, settings: null });
  expect(entries(library, "vocabulary").find((entry) => entry.id === "vocab-added").japanese).toBe("Mae");
  expect(validateLibrary(library)).toEqual([]);
  const invalid = structuredClone(library);
  invalid.questionSettings[question.id].choices = ["Wrong", "One", "Two", "Three"];
  expect(validateLibrary(invalid).join("\n")).toContain("choices must include");
  invalid.documents[0].file = "../outside.pdf";
  expect(validateLibrary(invalid).length).toBeGreaterThan(0);
});

test("local content API stages PDFs, saves atomically, backs up and rejects conflicts and cross-origin writes", async ({ request }) => {
  const initial = await (await request.get(`${url}/__content/library`)).json();
  const forbidden = await request.post(`${url}/__content/save`, { headers: { Origin: "https://untrusted.example" }, data: initial });
  expect(forbidden.status()).toBe(403);
  const invalid = structuredClone(initial.library);
  invalid.documents[0].pageCount = 0;
  expect((await request.post(`${url}/__content/save`, { data: { revision: initial.revision, library: invalid } })).status()).toBe(422);
  const pdf = await readFile(join(root, "docs", baseline.documents[0].file));
  const upload = await request.post(`${url}/__content/pdf?name=supplement.pdf`, { headers: { "Content-Type": "application/pdf" }, data: pdf });
  expect(upload.ok()).toBe(true);
  const imported = await upload.json();
  expect(imported.pages).toHaveLength(imported.pageCount);
  expect(imported.pages.some((page) => page.text.length > 20)).toBe(true);
  const draft = structuredClone(initial.library);
  upsertEntry(draft, "documents", { id: "supplement", title: "Additional Guide", version: "Test edition", file: imported.file, pageCount: imported.pageCount });
  upsertEntry(draft, "questions", { id: "question-added", rank: "gokyu", sourceId: "supplement", page: 1, prompt: "Additional guide question?", answer: "Reviewed answer", note: "Verified on page 1", active: true, settings: { written: true } });
  const retired = entries(draft, "vocabulary")[0];
  upsertEntry(draft, "vocabulary", { ...retired, active: false });
  const response = await request.post(`${url}/__content/save`, { data: { revision: initial.revision, library: draft } });
  expect(response.ok()).toBe(true);
  const result = await response.json();
  expect(result.revision).not.toBe(initial.revision);
  expect(JSON.parse(await readFile(join(directory, "content", "library.json"), "utf8"))).toEqual(draft);
  expect((await readdir(join(directory, "content", ".history"))).length).toBeGreaterThan(0);
  expect(await readFile(join(directory, "docs", imported.file))).toEqual(pdf);
  expect((await request.post(`${url}/__content/save`, { data: initial })).status()).toBe(409);
  await mkdir(join(directory, "src"), { recursive: true });
  for (const file of ["study-content.js", "practice-test-content.js", "practice-test-multiselect.js"]) await copyFile(join(root, "src", file), join(directory, "src", file));
  const runtime = await import(pathToFileURL(join(directory, "src", "practice-test-content.js")).href);
  expect(runtime.testQuestionBank.find((question) => question.id === "question-added")).toMatchObject({ sourceId: "supplement", sourceNote: "Verified on page 1", answer: "Reviewed answer" });
  expect(runtime.testQuestionBank.some((question) => question.id === retired.id)).toBe(false);
});

test("local editor supports draft review, saves, reloads and authoring forms", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${url}/tools/content-editor/index.html`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#draft-status")).toHaveText("Saved to repository");
  await expect(page.locator("#entry-count")).toHaveText("166 entries");
  const id = await page.locator("#entry-id").textContent();
  await page.getByLabel("English meaning", { exact: true }).fill("Attention - edited");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await expect(page.locator("#draft-status")).toHaveText("Unsaved draft");
  await page.getByRole("button", { name: "Review & save" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#change-list")).toContainText("Updated Vocabulary: Kyotsuke");
  await page.getByRole("button", { name: "Save to repository", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#draft-status")).toHaveText("Saved to repository");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("English meaning", { exact: true })).toHaveValue("Attention - edited");
  await expect(page.locator("#entry-id")).toHaveText(id);
  for (const [tab, field] of [["Questions", "Question"], ["Throws", "Japanese name"], ["Rank requirements", "Requirement"], ["Throw groups", "Group title"], ["Documents", "Title"], ["Guide sections", "Section data (JSON)"]]) {
    await page.getByRole("navigation", { name: "Content types" }).getByRole("button", { name: tab, exact: true }).click();
    await expect(page.getByLabel(field, { exact: true })).toBeVisible();
  }
  await page.getByRole("navigation", { name: "Content types" }).getByRole("button", { name: "Questions", exact: true }).click();
  await page.getByRole("button", { name: "Add entry" }).click();
  await page.getByLabel("Question", { exact: true }).fill("New local question?");
  await page.getByLabel("Source answer", { exact: true }).fill("New local answer");
  await page.getByLabel("PDF page", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await expect(page.locator("#message")).toHaveText("Applied to draft");
  await page.getByRole("button", { name: "Review & save" }).click();
  await page.getByRole("button", { name: "Save to repository", exact: true }).click();
  await expect(page.locator("#draft-status")).toHaveText("Saved to repository");
  await page.getByRole("navigation", { name: "Content types" }).getByRole("button", { name: "Documents", exact: true }).click();
  await page.getByRole("button", { name: "Add entry" }).click();
  await page.getByLabel("Add or replace PDF", { exact: true }).setInputFiles({ name: "additional-guide.pdf", mimeType: "application/pdf", buffer: await readFile(join(root, "docs", baseline.documents[0].file)) });
  await expect(page.locator("#message")).toContainText("PDF staged:");
  await expect(page.getByRole("region", { name: "PDF review" })).toBeVisible();
  await expect(page.locator("#pdf-text")).not.toHaveValue("");
  await page.getByLabel("Title", { exact: true }).fill("Additional reviewed source");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await expect(page.locator("#message")).toHaveText("Applied to draft");
  await page.getByRole("button", { name: "Review & save" }).click();
  await page.getByRole("button", { name: "Save to repository", exact: true }).click();
  await expect(page.locator("#draft-status")).toHaveText("Saved to repository");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("content-manager.png"), fullPage: true });
  expect(errors).toEqual([]);
  expect(await readdir(join(root, "dist"))).not.toContain("tools");
});