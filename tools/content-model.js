import Ajv from "ajv";

export const rankIds = ["rokyu", "gokyu", "yonkyu", "sankyu", "nikyu", "ikkyu"];
const reversedVocabulary = new Set(["sankyu:vocabulary:14:0:2", "sankyu:vocabulary:14:0:5"]);
const strings = { type: "array", items: { type: "string" } };
const schema = {
  type: "object",
  required: ["schemaVersion", "documents", "studySource", "studySections", "throwGroups", "pronunciations", "vocabularyGroups", "questionSettings", "supplements", "retiredQuestionIds", "videos"],
  additionalProperties: false,
  properties: {
    schemaVersion: { const: 1 },
    documents: { type: "array", minItems: 2, items: {
      type: "object", required: ["id", "file", "title", "version", "pageCount"], additionalProperties: false,
      properties: { id: { type: "string", pattern: "^[a-z0-9-]+$" }, file: { type: "string", pattern: String.raw`^[a-zA-Z0-9][a-zA-Z0-9._ -]*\.pdf$` }, title: { type: "string", minLength: 1 }, version: { type: "string" }, pageCount: { type: "integer", minimum: 1, maximum: 1000 } },
    } },
    studySource: { type: "object", required: ["file", "title", "version", "pageCount"], properties: { file: { type: "string" }, title: { type: "string" }, subtitle: { type: "string" }, version: { type: "string" }, pageCount: { type: "integer", minimum: 1 } }, additionalProperties: false },
    studySections: { type: "array", minItems: 1, items: {
      type: "object", required: ["id", "title", "detail", "pages"], properties: {
        id: { type: "string", minLength: 1 }, title: { type: "string", minLength: 1 }, detail: { type: "string" }, color: { type: "string" },
        pages: { type: "array", minItems: 1, items: {
          type: "object", required: ["number", "sourceId", "blocks"], properties: {
            number: { type: "integer", minimum: 1 }, sourceId: { type: "string" }, note: { type: "string" },
            blocks: { type: "array", items: { type: "object", required: ["heading"], properties: {
              heading: { type: "string" }, columns: strings, fields: strings, items: strings, paragraphs: strings, ordered: { type: "boolean" },
              rows: { type: "array", items: strings },
              questions: { type: "array", items: { type: "array", minItems: 3, maxItems: 3, items: [{ type: "integer" }, { type: "string" }, { type: "string" }] } },
              vocabularyIds: strings, questionIds: strings, requirementIds: strings, techniqueIds: strings,
              entryNotes: { type: "object", additionalProperties: { type: "string" } },
            }, additionalProperties: false } },
          }, additionalProperties: false,
        } },
      }, additionalProperties: false,
    } },
    throwGroups: { type: "array", minItems: 1, items: { type: "object", required: ["id", "title", "subtitle", "sourceId", "page", "throws", "throwIds"], properties: {
      id: { type: "string" }, title: { type: "string" }, subtitle: { type: "string" }, sourceId: { type: "string" }, page: { type: "integer", minimum: 1 }, throwIds: strings,
      throws: { type: "array", items: { type: "array", minItems: 2, maxItems: 3, items: [{ type: "string", minLength: 1 }, { type: "string", minLength: 1 }, { type: "integer", minimum: 1 }] } },
    }, additionalProperties: false } },
    pronunciations: { type: "object", additionalProperties: { type: "string" } },
    vocabularyGroups: { type: "array", items: strings },
    questionSettings: { type: "object", additionalProperties: { type: "object", properties: {
      separator: { enum: [", ", "; ", "\n", " and ", ". ", "#numbered"] }, answers: strings, distractors: strings, choices: { ...strings, minItems: 4, maxItems: 4, uniqueItems: true },
      ordered: { type: "boolean" }, numbered: { type: "boolean" }, stripNumber: { type: "boolean" }, any: { type: "boolean" }, written: { type: "boolean" }, count: { type: "integer", minimum: 1 }, unit: { type: "string" },
    }, additionalProperties: false } },
    supplements: { type: "object", additionalProperties: { type: "object", required: ["answer", "sourceNote", "references"], properties: {
      answer: { type: "string", minLength: 1 }, sourceNote: { type: "string", minLength: 1 }, references: { type: "array", items: { type: "object", required: ["label", "url"], properties: { label: { type: "string" }, url: { type: "string", pattern: "^https://" } }, additionalProperties: false } },
    }, additionalProperties: false } },
    retiredQuestionIds: { ...strings, uniqueItems: true },
    videos: { type: "object", additionalProperties: { anyOf: [{ type: "null" }, { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[A-Za-z0-9_-]{11}$" }, channelId: { type: "string" }, title: { type: "string" }, duration: { type: "string" } }, additionalProperties: false }] } },
  },
};
const checkSchema = new Ajv({ allErrors: true, strictTuples: false }).compile(schema);

const rowKinds = {
  vocabulary: { ids: "vocabularyIds", values: "rows", heading: "Vocabulary" },
  questions: { ids: "questionIds", values: "questions", heading: "General Information" },
  requirements: { ids: "requirementIds", values: "items" },
};
const sourceBlocks = (library) => library.studySections.flatMap((section) => section.pages.flatMap((page) => page.blocks.map((block) => ({ section, page, block }))));

function rowEntry(library, kind, location, id, index) {
  const { section, page, block } = location;
  const base = { id, rank: section.id, sourceId: page.sourceId, page: page.number, category: block.heading, note: block.entryNotes?.[id] ?? "", active: !library.retiredQuestionIds.includes(id) };
  if (kind === "vocabulary") {
    const row = block.rows[index];
    const japanese = row[reversedVocabulary.has(id) ? 0 : 1];
    return { ...base, name: japanese, japanese, english: row[reversedVocabulary.has(id) ? 1 : 0], pronunciation: library.pronunciations[japanese.toLowerCase()] ?? "", settings: library.questionSettings[id] ?? null };
  }
  if (kind === "questions") {
    const [, prompt, answer] = block.questions[index];
    return { ...base, name: prompt || "Blank source prompt", prompt, answer, settings: library.questionSettings[id] ?? null, supplement: library.supplements[id] ?? null };
  }
  return { ...base, name: block.items[index], text: block.items[index], techniqueId: block.techniqueIds?.[index] ?? "" };
}

export function entries(library, kind) {
  const collections = { groups: library.throwGroups, documents: library.documents, sections: library.studySections };
  if (collections[kind]) return collections[kind].map((record) => ({ ...record, name: record.title }));
  if (kind === "throws") return library.throwGroups.flatMap((group) => group.throws.map(([name, translation, page], index) => ({
    id: group.throwIds[index], name, translation, group: group.id, sourceId: group.sourceId, page: page ?? group.page, video: library.videos[group.throwIds[index]]?.id ?? "",
  })));
  const descriptor = rowKinds[kind];
  if (!descriptor) throw new Error("Unknown content type");
  return sourceBlocks(library).filter(({ section }) => rankIds.includes(section.id)).flatMap((location) =>
    (location.block[descriptor.ids] ?? []).map((id, index) => rowEntry(library, kind, location, id, index)),
  );
}

function uniqueErrors(values, label) {
  return new Set(values).size === values.length ? [] : [`Duplicate ${label}`];
}
function pageErrors(sources, sourceId, page, label) {
  const source = sources.get(sourceId);
  if (!source) return [`${label}: unknown document ${sourceId}`];
  return page > source.pageCount ? [`${label}: page ${page} exceeds ${source.title}`] : [];
}
function blockIdErrors({ section, block }) {
  const errors = [];
  function checkIds(values, ids, label) {
    if (values && (!ids || ids.length !== values.length || ids.some((id) => !id))) errors.push(`${section.title}/${block.heading}: missing stable ${label} IDs`);
  }
  if (block.heading.startsWith("Vocabulary")) checkIds(block.rows, block.vocabularyIds, "vocabulary");
  checkIds(block.questions, block.questionIds, "question");
  if (rankIds.includes(section.id) && (block.heading.startsWith("Tachi Waza") || block.heading === "Nage No Kata")) checkIds(block.items, block.requirementIds, "requirement");
  return errors;
}
function structureErrors(library) {
  const sources = new Map(library.documents.map((document) => [document.id, document]));
  const errors = [
    ...uniqueErrors(library.documents.map((document) => document.id), "document ID"),
    ...uniqueErrors(library.studySections.map((section) => section.id), "section ID"),
    ...uniqueErrors(library.throwGroups.map((group) => group.id), "throw group ID"),
  ];
  for (const id of ["guide", "handbook"]) if (!sources.has(id)) errors.push(`Missing source document: ${id}`);
  for (const id of rankIds) if (!library.studySections.some((section) => section.id === id)) errors.push(`Missing rank: ${id}`);
  for (const location of sourceBlocks(library)) {
    errors.push(...pageErrors(sources, location.page.sourceId, location.page.number, location.section.title), ...blockIdErrors(location));
  }
  for (const group of library.throwGroups) {
    if (group.throwIds.length !== group.throws.length) errors.push(`${group.title}: missing stable throw IDs`);
    for (const row of group.throws) errors.push(...pageErrors(sources, group.sourceId, row[2] ?? group.page, group.title));
  }
  return errors;
}
function settingErrors(library, id, settings, question) {
  if (!question) return [`Unknown question settings: ${id}`];
  const errors = [];
  const vocabularyAnswer = reversedVocabulary.has(id) ? question.english : question.japanese;
  const answer = library.supplements[id]?.answer ?? question.answer ?? vocabularyAnswer;
  if (settings.choices && !settings.choices.includes(answer)) errors.push(`${question.name}: choices must include the exact answer`);
  if (!settings.written && !settings.choices && !settings.answers && !settings.separator) errors.push(`${question.name}: list needs answers or a separator`);
  if (settings.answers && (settings.answers.length < 2 || new Set(settings.answers).size !== settings.answers.length)) errors.push(`${question.name}: list answers must be distinct`);
  if (settings.count && settings.answers && settings.count > settings.answers.length) errors.push(`${question.name}: required count exceeds answer count`);
  return errors;
}
function relationshipErrors(library) {
  const questions = [...entries(library, "questions"), ...entries(library, "vocabulary")];
  const questionIds = new Set(questions.map((question) => question.id));
  const throws = entries(library, "throws");
  const requirements = entries(library, "requirements");
  const errors = [...uniqueErrors([...questions.map((question) => question.id)], "question/vocabulary ID"), ...uniqueErrors(throws.map((technique) => technique.id), "throw ID")];
  for (const rank of rankIds) errors.push(...uniqueErrors(requirements.filter((entry) => entry.rank === rank).map((entry) => entry.id), `${rank} requirement ID`));
  for (const item of requirements) if (item.techniqueId && !throws.some((technique) => technique.id === item.techniqueId)) errors.push(`${item.name}: unknown linked throw`);
  for (const [id, settings] of Object.entries(library.questionSettings)) errors.push(...settingErrors(library, id, settings, questions.find((entry) => entry.id === id)));
  for (const id of [...library.retiredQuestionIds, ...Object.keys(library.supplements)]) if (!questionIds.has(id)) errors.push(`Unknown question ID: ${id}`);
  for (const id of Object.keys(library.videos)) if (!throws.some((technique) => technique.id === id)) errors.push(`Unknown video throw: ${id}`);
  return errors;
}

export function validateLibrary(library) {
  if (!checkSchema(library)) return checkSchema.errors.map((error) => `${error.instancePath || "/"}: ${error.message}`);
  const errors = structureErrors(library);
  return errors.length ? errors : relationshipErrors(library);
}

function locate(library, descriptor, id) {
  const location = sourceBlocks(library).find(({ block }) => block[descriptor.ids]?.includes(id));
  return location ? { ...location, index: location.block[descriptor.ids].indexOf(id) } : null;
}
function upsertGroup(library, record) {
  const index = library.throwGroups.findIndex((group) => group.id === record.id);
  const group = { ...(library.throwGroups[index] ?? { throws: [], throwIds: [] }), id: record.id, title: record.title, subtitle: record.subtitle, sourceId: record.sourceId, page: Number(record.page) };
  if (index < 0) library.throwGroups.push(group); else library.throwGroups[index] = group;
}
function upsertDocument(library, record) {
  const value = { id: record.id, title: record.title, file: record.file, version: record.version, pageCount: Number(record.pageCount) };
  const index = library.documents.findIndex((entry) => entry.id === record.id);
  if (index < 0) library.documents.push(value); else library.documents[index] = value;
  if (record.id === "guide") Object.assign(library.studySource, { file: value.file, title: value.title, version: value.version, pageCount: value.pageCount });
}
function upsertThrow(library, record) {
  const previous = library.throwGroups.find((group) => group.throwIds.includes(record.id));
  const target = library.throwGroups.find((group) => group.id === record.group);
  if (!target) throw new Error("Choose a throw group");
  let index = target.throws.length;
  if (previous) {
    const oldIndex = previous.throwIds.indexOf(record.id);
    if (target === previous) index = oldIndex;
    previous.throwIds.splice(oldIndex, 1);
    previous.throws.splice(oldIndex, 1);
  }
  target.throwIds.splice(index, 0, record.id);
  target.throws.splice(index, 0, [record.name, record.translation, Number(record.page)]);
  const oldVideo = library.videos[record.id];
  const verified = oldVideo?.id === record.video ? oldVideo : {};
  library.videos[record.id] = record.video ? { ...verified, id: record.video, title: record.name, duration: verified.duration ?? "" } : null;
}
function targetBlock(library, kind, record, previous) {
  const section = library.studySections.find((entry) => entry.id === record.rank);
  if (!section) throw new Error("Choose a rank");
  let page = section.pages.find((entry) => entry.number === Number(record.page) && entry.sourceId === record.sourceId);
  if (!page) { page = { number: Number(record.page), sourceId: record.sourceId, blocks: [] }; section.pages.push(page); }
  const heading = rowKinds[kind].heading ?? record.category;
  if (previous?.section === section && previous.page === page && (kind !== "requirements" || previous.block.heading === heading)) return previous.block;
  let block = page.blocks.find((entry) => entry.heading === heading);
  if (!block) { block = { heading }; page.blocks.push(block); }
  return block;
}
function removeRow(previous, descriptor, id) {
  if (!previous) return;
  previous.block[descriptor.ids].splice(previous.index, 1);
  previous.block[descriptor.values].splice(previous.index, 1);
  if (descriptor.ids === "requirementIds") previous.block.techniqueIds?.splice(previous.index, 1);
  if (previous.block.entryNotes) delete previous.block.entryNotes[id];
}
function rowValue(kind, record, number) {
  if (kind === "questions") return [number, record.prompt, record.answer];
  if (kind === "vocabulary") return reversedVocabulary.has(record.id) ? [record.japanese, record.english] : [record.english, record.japanese];
  return record.text;
}
function updateQuestionMetadata(library, kind, record) {
  if (kind === "requirements") return;
  library.retiredQuestionIds = library.retiredQuestionIds.filter((id) => id !== record.id);
  if (!record.active) library.retiredQuestionIds.push(record.id);
  if (record.settings) library.questionSettings[record.id] = record.settings; else delete library.questionSettings[record.id];
  if (kind === "vocabulary") library.pronunciations[record.japanese.toLowerCase()] = record.pronunciation ?? "";
  if (kind === "questions") {
    if (record.supplement) library.supplements[record.id] = record.supplement; else delete library.supplements[record.id];
  }
}
function upsertSourceEntry(library, kind, record) {
  const descriptor = rowKinds[kind];
  if (!descriptor) throw new Error("Unknown content type");
  const previous = locate(library, descriptor, record.id);
  const block = targetBlock(library, kind, record, previous);
  block[descriptor.ids] ??= [];
  block[descriptor.values] ??= [];
  const index = previous?.block === block ? previous.index : block[descriptor.ids].length;
  const number = previous?.block.questions?.[previous.index]?.[0] ?? index + 1;
  removeRow(previous, descriptor, record.id);
  if (kind === "requirements") {
    block.techniqueIds ??= block.items.map(() => "");
    block.techniqueIds.splice(index, 0, record.techniqueId ?? "");
  }
  block[descriptor.ids].splice(index, 0, record.id);
  block[descriptor.values].splice(index, 0, rowValue(kind, record, number));
  if (kind === "vocabulary") block.columns ??= ["English", "Japanese"];
  block.entryNotes ??= {};
  if (record.note) block.entryNotes[record.id] = record.note;
  updateQuestionMetadata(library, kind, record);
}

export function upsertEntry(library, kind, record) {
  const handlers = { groups: upsertGroup, documents: upsertDocument, throws: upsertThrow };
  if (handlers[kind]) return handlers[kind](library, record);
  if (kind === "sections") {
    const index = library.studySections.findIndex((entry) => entry.id === record.id);
    if (index < 0) throw new Error("Unknown section");
    library.studySections[index] = record.section;
    return;
  }
  upsertSourceEntry(library, kind, record);
}