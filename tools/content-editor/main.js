import { createIcons, Plus, Save, Download, Upload, RotateCcw, ExternalLink, CheckCheck } from "lucide";
import { entries, upsertEntry, validateLibrary, rankIds } from "../content-model.js";
import "./style.css";

const icons = { Plus, Save, Download, Upload, RotateCcw, ExternalLink, CheckCheck };
const find = (id) => document.getElementById(id);
const types = { documents: "Documents", vocabulary: "Vocabulary", questions: "Questions", throws: "Throws", requirements: "Rank requirements", groups: "Throw groups", sections: "Guide sections" };
let library;
let original;
let revision;
let kind = "vocabulary";
let selected;
let dirtyForm = false;
let stagedPdf;
let previewUrl;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function message(text, error = false) {
  find("message").textContent = text;
  find("message").classList.toggle("error", error);
}
async function api(path, payload) {
  const response = await fetch(path, payload === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? data.errors?.join("\n") ?? "Request failed");
  return data;
}
function draftChanged() { return JSON.stringify(library) !== JSON.stringify(original); }
function updateStatus() {
  find("draft-status").textContent = draftChanged() ? "Unsaved draft" : "Saved to repository";
  find("review").disabled = !draftChanged();
}
function discardForm() { return !dirtyForm || globalThis.confirm("Discard unapplied form changes?"); }
function options(select, items, value) {
  for (const [id, label] of items) {
    const option = node("option", label);
    option.value = id;
    select.append(option);
  }
  select.value = value ?? "";
}
function field(name, label, value = "", config = {}) {
  const wrapper = node("label", label, config.wide ? "wide" : "");
  const textControl = config.multiline ? "textarea" : "input";
  const input = node(config.options ? "select" : textControl);
  input.name = name;
  input.id = `field-${name}`;
  if (config.options) options(input, config.options, value);
  else if (config.type === "checkbox") { input.type = "checkbox"; input.checked = Boolean(value); wrapper.classList.add("checkbox-field"); }
  else {
    input.value = value ?? "";
    if (!config.multiline) input.type = config.type ?? "text";
  }
  if (config.multiline) input.rows = config.rows ?? 4;
  if (config.required) input.required = true;
  if (config.readonly) input.readOnly = true;
  if (config.type === "number") { input.min = 1; input.step = 1; }
  input.autocomplete = "off";
  input.setAttribute("autocorrect", "off");
  input.spellcheck = false;
  wrapper.append(input);
  find("entry-form").append(wrapper);
  return input;
}
const lines = (value) => value.split("\n").map((entry) => entry.trim()).filter(Boolean);
const sourceOptions = () => library.documents.map((source) => [source.id, source.title]);
const rankOptions = () => library.studySections.filter((section) => rankIds.includes(section.id)).map((section) => [section.id, `${section.title} - ${section.detail}`]);

function answerSettings(record) {
  const settings = record.settings;
  let mode = "auto";
  if (settings?.written) mode = "written";
  else if (settings?.choices) mode = "choices";
  else if (settings) mode = settings.ordered ? "ordered" : "list";
  const format = field("format", "Answer format", mode, { options: [["auto", "Automatic"], ["written", "Written only"], ["choices", "Single answer choices"], ["list", "Select multiple"], ["ordered", "Ordered selections"]] });
  const derived = settings?.answers ?? record.answer?.split(settings?.separator === "#numbered" ? /[1-4]\)/ : settings?.separator).map((part) => part.trim()).filter(Boolean) ?? [];
  field("choices", "Choices (four, one per line)", settings?.choices?.join("\n") ?? "", { multiline: true, wide: true });
  field("answerItems", "Answer items (one per line)", derived.join("\n"), { multiline: true, wide: true });
  field("distractors", "Incorrect alternatives (one per line)", settings?.distractors?.join("\n") ?? "", { multiline: true, wide: true });
  field("requiredCount", "Required selections", settings?.count ?? (derived.length || 1), { type: "number" });
  field("any", "Accept any required number from this list", settings?.any, { type: "checkbox" });
  function toggle() {
    find("field-choices").parentElement.hidden = format.value !== "choices";
    for (const name of ["answerItems", "distractors", "requiredCount", "any"]) find(`field-${name}`).parentElement.hidden = !["list", "ordered"].includes(format.value);
  }
  format.addEventListener("change", toggle);
  toggle();
}
function readSettings(data, previous) {
  if (data.get("format") === "auto") return null;
  if (data.get("format") === "written") return { written: true };
  if (data.get("format") === "choices") return { choices: lines(data.get("choices")) };
  const settings = {
    ...previous,
    answers: lines(data.get("answerItems")), distractors: lines(data.get("distractors")),
    count: Number(data.get("requiredCount")), any: data.get("any") === "on", ordered: data.get("format") === "ordered",
  };
  delete settings.choices;
  delete settings.written;
  return settings;
}

function renderQuestionFields(record) {
  if (kind === "vocabulary") {
    field("japanese", "Japanese term", record.japanese, { required: true });
    field("english", "English meaning", record.english, { required: true });
    field("pronunciation", "Phonetic pronunciation", record.pronunciation, { wide: true });
  } else {
    field("prompt", "Question", record.prompt, { multiline: true, wide: true });
    field("answer", "Source answer", record.answer, { multiline: true, wide: true });
    field("supplement", "Supplemental answer data (JSON, optional)", record.supplement ? JSON.stringify(record.supplement, null, 2) : "", { multiline: true, wide: true });
  }
  field("active", "Include in Practice Test and Flashcards", record.active !== false, { type: "checkbox", wide: true });
  answerSettings(record);
}

function renderForm(record) {
  selected = record;
  dirtyForm = false;
  find("entry-title").textContent = record.name || `New ${types[kind]}`;
  find("entry-id").textContent = record.id;
  find("entry-form").replaceChildren();
  find("pdf-review").hidden = true;
  const form = find("entry-form");
  if (kind === "documents") {
    field("title", "Title", record.title, { required: true });
    field("version", "Version", record.version);
    field("file", "PDF file", record.file, { readonly: true, required: true });
    field("pageCount", "Page count", record.pageCount ?? 1, { type: "number" });
    const upload = field("pdfUpload", "Add or replace PDF", "", { type: "file", wide: true });
    upload.accept = ".pdf,application/pdf";
    upload.addEventListener("change", () => void uploadPdf(upload.files[0]));
  } else if (kind === "sections") {
    field("section", "Section data (JSON)", JSON.stringify(record, (key, value) => key === "name" ? undefined : value, 2), { multiline: true, rows: 24, wide: true, required: true });
  } else if (kind === "groups") {
    field("title", "Group title", record.title, { required: true });
    field("subtitle", "Subtitle", record.subtitle);
    field("sourceId", "Source document", record.sourceId ?? "handbook", { options: sourceOptions() });
    field("page", "Default PDF page", record.page ?? 1, { type: "number" });
  } else if (kind === "throws") {
    field("name", "Japanese name", record.name, { required: true });
    field("translation", "English name", record.translation, { required: true });
    field("group", "Curriculum group", record.group ?? library.throwGroups[0].id, { options: library.throwGroups.map((group) => [group.id, group.title]) });
    field("page", "PDF page", record.page ?? 1, { type: "number" });
    field("video", "YouTube video ID (optional)", record.video);
  } else {
    field("rank", "Source rank", record.rank ?? "rokyu", { options: rankOptions() });
    field("sourceId", "Source document", record.sourceId ?? "guide", { options: sourceOptions() });
    field("page", "PDF page", record.page ?? 1, { type: "number" });
    if (kind === "requirements") {
      field("category", "Requirement type", record.category ?? "Tachi Waza - Standing Techniques", { options: [["Tachi Waza - Standing Techniques", "Standing techniques"], ["Nage No Kata", "Nage No Kata"]] });
      field("text", "Requirement", record.text, { multiline: true, wide: true, required: true });
      field("techniqueId", "Linked catalog throw", record.techniqueId ?? "", { options: [["", "No direct throw"], ...entries(library, "throws").map((throwing) => [throwing.id, throwing.name])], wide: true });
    } else {
      renderQuestionFields(record);
    }
    field("note", "Reference note", record.note, { multiline: true, wide: true });
  }
  const actions = node("div", undefined, "form-actions wide");
  const apply = node("button", "Apply to draft", "primary");
  apply.type = "submit";
  actions.append(apply);
  form.append(actions);
  form.oninput = () => { dirtyForm = true; message("Unapplied form changes"); };
  form.onsubmit = (event) => { event.preventDefault(); applyForm(); };
}

function applyForm() {
  try {
    const data = new FormData(find("entry-form"));
    const record = { ...selected, ...Object.fromEntries(data) };
    if (["questions", "vocabulary"].includes(kind)) {
      record.active = data.get("active") === "on";
      record.settings = readSettings(data, selected.settings);
    }
    if (kind === "questions") record.supplement = data.get("supplement").trim() ? JSON.parse(data.get("supplement")) : null;
    if (kind === "sections") {
      record.section = JSON.parse(data.get("section"));
      if (record.section.id !== selected.id) throw new Error("Section IDs cannot be changed");
    }
    const next = structuredClone(library);
    upsertEntry(next, kind, record);
    const errors = validateLibrary(next);
    if (errors.length) throw new Error(errors.join("\n"));
    library = next;
    renderList();
    renderForm(entries(library, kind).find((entry) => entry.id === record.id));
    updateStatus();
    message("Applied to draft");
  } catch (error) { message(error.message, true); }
}

function renderList() {
  const search = find("search").value.toLowerCase();
  const rank = find("rank-filter").value;
  const all = entries(library, kind).filter((entry) => (!rank || entry.rank === rank) && JSON.stringify(entry).toLowerCase().includes(search));
  find("rank-filter").hidden = !["questions", "vocabulary", "requirements"].includes(kind);
  find("new-entry").hidden = kind === "sections";
  find("entry-count").textContent = `${all.length} entries`;
  find("entry-list").replaceChildren(...all.map((entry) => {
    const button = node("button", undefined, "entry-row");
    button.setAttribute("aria-pressed", String(entry.id === selected?.id));
    button.append(node("strong", entry.name));
    button.append(node("small", [entry.rank, entry.sourceId, entry.active === false ? "Excluded" : ""].filter(Boolean).join(" / ")));
    button.addEventListener("click", () => {
      if (!discardForm()) return;
      renderForm(entry);
      renderList();
    });
    return button;
  }));
  if (!all.length) find("entry-list").append(node("p", "No matching entries", "empty"));
}
function selectType(type) {
  if (!discardForm()) return;
  kind = type;
  find("search").value = "";
  find("rank-filter").value = "";
  document.querySelectorAll("[data-type]").forEach((button) => button.setAttribute("aria-current", button.dataset.type === kind ? "page" : "false"));
  const first = entries(library, kind)[0];
  if (first) renderForm(first); else newEntry();
  renderList();
}
function newEntry() {
  if (!discardForm()) return;
  const prefix = kind === "documents" ? "source" : kind;
  renderForm({ id: `${prefix}-${crypto.randomUUID()}`, name: "", active: true });
  renderList();
}
async function load() {
  try {
    const response = await api("/__content/library");
    library = response.library;
    original = structuredClone(library);
    revision = response.revision;
    dirtyForm = false;
    selectType(kind);
    updateStatus();
    message("");
  } catch (error) { message(error.message, true); }
}
function exportDraft() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(library, null, 2) + "\n"], { type: "application/json" }));
  const link = node("a");
  link.href = url;
  link.download = "wj-content-draft.json";
  link.click();
  URL.revokeObjectURL(url);
}
async function uploadPdf(file) {
  if (!file) return;
  message("Reading PDF...");
  try {
    const response = await fetch(`/__content/pdf?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    stagedPdf = result;
    find("field-file").value = result.file;
    find("field-pageCount").value = result.pageCount;
    if (!find("field-title").value) find("field-title").value = file.name.replace(/\.pdf$/i, "");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    find("pdf-preview").src = previewUrl;
    find("pdf-page").replaceChildren();
    options(find("pdf-page"), result.pages.map((page) => [String(page.number), `Page ${page.number}${page.needsOcr ? " / scanned" : ""}`]), "1");
    find("pdf-review").hidden = false;
    showPdfPage();
    dirtyForm = true;
    message(`PDF staged: ${result.pageCount} pages`);
  } catch (error) { message(error.message, true); }
}
function showPdfPage() {
  const page = stagedPdf?.pages.find((entry) => entry.number === Number(find("pdf-page").value));
  find("pdf-text").value = page?.text ?? "";
  find("pdf-preview").src = `${previewUrl}#page=${page?.number ?? 1}`;
}
function changeList() {
  const changes = node("ul");
  for (const type of Object.keys(types)) {
    const before = new Map(entries(original, type).map((entry) => [entry.id, entry]));
    for (const record of entries(library, type)) {
      if (JSON.stringify(before.get(record.id)) !== JSON.stringify(record)) changes.append(node("li", `${before.has(record.id) ? "Updated" : "Added"} ${types[type]}: ${record.name}`));
      before.delete(record.id);
    }
    for (const record of before.values()) changes.append(node("li", `Removed ${types[type]}: ${record.name}`));
  }
  if (!changes.children.length) changes.append(node("li", "Content metadata updated"));
  return changes;
}

async function review() {
  if (dirtyForm) { message("Apply form changes before reviewing", true); return; }
  try {
    message("Validating draft...");
    const result = await api("/__content/validate", { library });
    find("validation-errors").textContent = result.errors.join("\n");
    find("validation-errors").hidden = !result.errors.length;
    find("confirm-save").disabled = Boolean(result.errors.length);
    find("change-list").replaceChildren(changeList());
    find("save-dialog").showModal();
    message(result.errors.length ? "Validation needs attention" : "Draft validated", Boolean(result.errors.length));
  } catch (error) { message(error.message, true); }
}

for (const [type, label] of Object.entries(types)) {
  const button = node("button", label);
  button.dataset.type = type;
  button.addEventListener("click", () => selectType(type));
  find("editor-tabs").append(button);
}
for (const rank of rankIds) { const option = node("option", rank); option.value = rank; find("rank-filter").append(option); }
find("search").addEventListener("input", renderList);
find("rank-filter").addEventListener("change", renderList);
find("new-entry").addEventListener("click", newEntry);
find("export").addEventListener("click", exportDraft);
find("import").addEventListener("click", () => find("import-file").click());
find("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file || !discardForm()) return;
  try {
    const next = JSON.parse(await file.text());
    const errors = validateLibrary(next);
    if (errors.length) throw new Error(errors.join("\n"));
    library = next; dirtyForm = false; selectType(kind); updateStatus(); message("Imported into draft");
  } catch (error) { message(error.message, true); }
  event.target.value = "";
});
find("reload").addEventListener("click", () => {
  if ((draftChanged() || dirtyForm) && !globalThis.confirm("Discard the current draft and reload from disk?")) return;
  void load();
});
find("validate").addEventListener("click", async () => {
  try { const result = await api("/__content/validate", { library }); message(result.errors.join("\n") || "Draft validated", Boolean(result.errors.length)); }
  catch (error) { message(error.message, true); }
});
find("review").addEventListener("click", review);
find("cancel-save").addEventListener("click", () => find("save-dialog").close());
find("confirm-save").addEventListener("click", async () => {
  find("confirm-save").disabled = true;
  try {
    const result = await api("/__content/save", { revision, library });
    library = result.library; original = structuredClone(library); revision = result.revision;
    updateStatus(); find("save-dialog").close(); message("Saved to repository. Backup created.");
  } catch (error) { find("validation-errors").hidden = false; find("validation-errors").textContent = error.message; }
  finally { find("confirm-save").disabled = false; }
});
find("pdf-page").addEventListener("change", showPdfPage);
find("ocr-page").addEventListener("click", async () => {
  if (!stagedPdf) return;
  find("ocr-page").disabled = true;
  try {
    message("Running local OCR...");
    const number = Number(find("pdf-page").value);
    const result = await api("/__content/ocr", { file: stagedPdf.file, page: number });
    stagedPdf.pages.find((page) => page.number === number).text = result.text;
    showPdfPage(); message("OCR complete");
  } catch (error) { message(error.message, true); }
  finally { find("ocr-page").disabled = false; }
});
window.addEventListener("beforeunload", (event) => {
  if (library && (dirtyForm || draftChanged())) event.preventDefault();
});
createIcons({ icons });
await load();