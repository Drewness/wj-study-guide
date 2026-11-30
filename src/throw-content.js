import library from "../content/library.json" with { type: "json" };
import { studySections } from "./study-content.js";

export const throwGroups = library.throwGroups;

export function normalizeTechnique(value) {
  return value.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

const aliases = { sasetsurikomiashi: "sasaetsurikomiashi" };

export const practiceRanks = studySections
  .filter((section) =>
    ["rokyu", "gokyu", "yonkyu", "sankyu", "nikyu", "ikkyu"].includes(
      section.id,
    ),
  )
  .map((section) => ({
    id: section.id,
    title: section.title,
    detail: section.detail,
    color: section.color,
    page: section.pages[0].number,
    sourceId: section.pages[0].sourceId ?? "guide",
    requirements: section.pages.flatMap((page) =>
      page.blocks
        .filter(
          (block) =>
            block.heading.startsWith("Tachi Waza") ||
            block.heading === "Nage No Kata",
        )
        .flatMap((block) =>
          block.items
            .flatMap((text, index) => text ? [{
              id: block.requirementIds?.[index] ?? text,
              techniqueId: block.techniqueIds?.[index] ?? "",
              text,
              page: page.number,
              sourceId: page.sourceId ?? "guide",
              category: block.heading,
            }] : []),
        ),
    ),
  }));

export function getPracticeRanks(rank) {
  const ceiling = practiceRanks.findIndex((entry) => entry.id === rank);
  return practiceRanks.slice(0, ceiling + 1);
}

function techniqueRanks(id) {
  return practiceRanks
    .filter((rank) =>
      rank.requirements.some((requirement) => {
        if (requirement.techniqueId) return requirement.techniqueId === id;
        const name = normalizeTechnique(requirement.text.split(" - ")[0]);
        return (aliases[name] ?? name) === id;
      }),
    )
    .map((rank) => rank.id);
}

function restriction(id) {
  if (["kanibasami", "kawazugake"].includes(id))
    return "The handbook lists this throw as prohibited in IJF competition (direct hansoku-make). Reference study only; consult Sensei and current rules.";
  if (["morotegari", "kuchikitaoshi", "kibisugaeshi"].includes(id))
    return "The handbook's 2026 note says grabbing legs or trousers in standing is penalized with shido. Confirm current competition rules with Sensei.";
  return "";
}

export const throwingTechniques = throwGroups.flatMap((group) =>
  group.throws.map(([name, translation, page], index) => {
    const id = group.throwIds?.[index] ?? normalizeTechnique(name);
    return {
      id,
      name,
      translation,
      group: group.id,
      order: index + 1,
      page: page ?? group.page,
      sourceId: group.sourceId ?? "handbook",
      ranks: techniqueRanks(id),
      restriction: restriction(id),
    };
  }),
);

export function filterTechniques({
  query = "",
  group = "all",
  rank = "all",
} = {}) {
  const includedRanks = new Set(getPracticeRanks(rank).map((entry) => entry.id));
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizeTechnique);
  const exact = throwingTechniques.find(
    (technique) => normalizeTechnique(technique.name) === normalizeTechnique(query),
  );
  return throwingTechniques.filter((technique) => {
    const text = normalizeTechnique(
      `${technique.name} ${technique.translation}`,
    );
    const matches = exact
      ? technique.id === exact.id
      : words.every((word) => text.includes(word));
    return (
      (group === "all" || technique.group === group) &&
      (rank === "all" || technique.ranks.some((id) => includedRanks.has(id))) &&
      matches
    );
  });
}
