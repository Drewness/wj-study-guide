import library from "../content/library.json" with { type: "json" };
import { getQuestionPool } from "./practice-test-content.js";
import { getMultiSelectDefinition } from "./practice-test-multiselect.js";

const reversedRows = new Set(["sankyu:vocabulary:14:0:2", "sankyu:vocabulary:14:0:5"]);

export function getPronunciation(value) {
  return library.pronunciations[value?.trim().toLowerCase()] ?? "";
}

function answerItem(text) {
  const parenthesis = text.indexOf(" (");
  if (parenthesis > 0 && text.endsWith(")")) {
    return { lead: text.slice(0, parenthesis), gloss: text.slice(parenthesis + 2, -1), detail: "" };
  }
  for (const separator of [" - ", " / "]) {
    const boundary = text.indexOf(separator);
    if (boundary > 0) {
      return { lead: text.slice(0, boundary), gloss: text.slice(boundary + separator.length), detail: "" };
    }
  }
  const colon = text.indexOf(": ");
  if (colon > 0) return { lead: text.slice(0, colon), gloss: "", detail: text.slice(colon + 2) };
  return { lead: text, gloss: "", detail: "" };
}

const presentationSeparators = {
  "nikyu:general:16:0:0": "; ",
  "ikkyu:general:18:1:0": " - ",
};

function presentationEntries(question, definition) {
  if (question.id === "nikyu:general:16:0:4" && question.answer === "Dangerous techniques and those only using muscle.") return ["Dangerous techniques", "Those only using muscle"];
  const separator = presentationSeparators[question.id];
  if (separator) return question.answer.split(separator).map((entry) => entry.trim());
  if (definition.stripNumber) return question.answer.split(definition.separator).map((entry) => entry.trim());
  return definition.answers;
}

export function getAnswerPresentation(question) {
  const definition = getMultiSelectDefinition(question);
  if (!definition && !presentationSeparators[question.id]) {
    return {
      layout: "prose",
      items: [{ lead: question.answer || "No guide answer supplied", gloss: "", detail: "" }],
      note: "",
    };
  }
  const entries = presentationEntries(question, definition);
  const items = entries.map(answerItem);
  let layout = "list";
  if (entries.length === 2 || entries.length === 4) layout = "grid";
  if (["numbers", "ranks"].includes(definition?.unit) || entries.length > 6) layout = "numbers";
  return {
    layout,
    items,
    note: definition?.any
      ? `Any ${definition.count} of these ${entries.length} verified examples. This is not an exhaustive list of American Olympic judo medalists.`
      : "",
  };
}

export function getFlashcards(rank) {
  return getQuestionPool(rank, ["vocabulary", "general"]).map((question) => {
    if (question.category === "general") {
      return {
        id: question.id,
        category: "general",
        prompt: question.prompt,
        english: question.answer,
        japanese: "",
        hasAnswer: question.hasAnswer,
        presentation: getAnswerPresentation(question),
        references: question.references ?? [],
        rank: question.rankTitle,
        page: question.page,
        sourceId: question.sourceId,
        sourceNote: question.sourceNote,
      };
    }
    const term = question.prompt.replace("Complete the vocabulary pair: ", "");
    const reversed = reversedRows.has(question.id);
    return {
      id: question.id,
      category: "vocabulary",
      prompt: term,
      english: reversed ? question.answer : term,
      japanese: reversed ? term : question.answer,
      hasAnswer: question.hasAnswer,
      rank: question.rankTitle,
      page: question.page,
      sourceId: question.sourceId,
      sourceNote: question.sourceNote,
    };
  });
}

export function shuffleFlashcards(cards, random = Math.random) {
  const shuffled = [...cards];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}
