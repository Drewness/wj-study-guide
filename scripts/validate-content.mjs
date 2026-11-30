import { readFile, access } from "node:fs/promises";
import { validateLibrary } from "../tools/content-model.js";

const library = JSON.parse(await readFile(new URL("../content/library.json", import.meta.url), "utf8"));
const errors = validateLibrary(library);
if (!errors.length) {
  const missing = await Promise.all(library.documents.map(async (document) => {
    try { await access(new URL(`../docs/${document.file}`, import.meta.url)); }
    catch { return `Missing PDF: ${document.file}`; }
    return null;
  }));
  errors.push(...missing.filter(Boolean));
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else console.log("Content library validated.");