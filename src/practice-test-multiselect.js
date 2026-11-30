import library from "../content/library.json" with { type: "json" };
export const definitions = library.questionSettings;

export function getMultiSelectDefinition(question) {
  const definition = definitions[question.id];
  if (!definition || definition.written || definition.choices) return null;
  let answers =
    definition.answers ??
    question.answer
      .split(definition.separator === "#numbered" ? /[1-4]\)/ : definition.separator)
      .map((part) => part.trim())
      .filter(Boolean);
  if (definition.numbered)
    answers = answers.map((part) => part.replace(/^[1-4]\.\s*/, ""));
  if (definition.stripNumber)
    answers = answers.map((part) => part.replace(/\(\d{1,2}\)$/, "").trimEnd());
  return {
    ...definition,
    answers,
    count: definition.count ?? answers.length,
    unit: definition.unit ?? "answers",
  };
}

export function withSupplementalAnswer(question) {
  const supplement = library.supplements[question.id];
  if (!supplement) return question;
  return {
    ...question,
    ...supplement,
    hasAnswer: true,
    supplemental: true,
  };
}
