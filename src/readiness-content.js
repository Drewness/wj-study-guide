import { studySections } from "./study-content.js";
import { getQuestionPool, testQuestionBank, summarizeTest } from "./practice-test-content.js";
import { getPracticeRanks } from "./throw-content.js";

function blockNamed(heading) {
  for (const section of studySections) for (const page of section.pages) {
    const block = page.blocks.find((entry) => entry.heading === heading);
    if (block) return { block, page: page.number, sourceId: page.sourceId ?? "guide" };
  }
  return null;
}

export function promotionPolicy(rankId) {
  const rank = studySections.find((section) => section.id === rankId);
  if (!rank) return null;
  const pointsSource = blockNamed("Senior Point Requirements");
  const timeSource = blockNamed("Time in Grade Requirements");
  const rules = blockNamed("Points and Time in Grade");
  const row = (source) => source?.block.rows?.find(([name]) => name.split(/[ (]/)[0].toLowerCase() === rankId)?.[1] ?? "";
  const points = row(pointsSource).match(/^(\d+(?:\.\d+)?) points?$/i);
  const time = row(timeSource).match(/^(\d+) months?\b/i);
  const written = rules?.block.items?.find((item) => item.includes("written exam"))?.match(/at least (\d+)%/);
  const practical = rules?.block.items?.find((item) => item.includes("Practical tests"))?.match(/at least (\d+)/);
  const classes = timeSource?.block.paragraphs?.some((text) => text.includes("two pre test classes")) ? 2 : null;
  const record = blockNamed("Rank Requirements & Promotion History");
  const recordRow = record?.block.rows?.find(([name]) => name.toLowerCase().startsWith(rankId));
  const alternativeMonths = recordRow?.map((cell) => cell.match(/^(\d+) months?/i)).find(Boolean)?.[1];
  return {
    rank: rankId, title: rank.title, detail: rank.detail,
    points: points ? Number(points[1]) : null,
    months: time ? Number(time[1]) : null,
    alternateMonths: alternativeMonths ? Number(alternativeMonths) : null,
    writtenMinimum: written ? Number(written[1]) : null,
    practicalMinimum: practical ? Number(practical[1]) : null,
    classes,
    pointsSource, timeSource, rulesSource: rules,
    recordSource: record,
  };
}

export function parseCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1900 || year > 2200) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value ? date : null;
}

export function addCalendarMonths(value, months) {
  const date = parseCalendarDate(value);
  if (!date || !Number.isInteger(months) || months < 0) return null;
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(date.getUTCFullYear(), month, Math.min(date.getUTCDate(), lastDay))).toISOString().slice(0, 10);
}

export function todayDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function timeInGrade(lastPromotion, months, today = todayDate()) {
  const start = parseCalendarDate(lastPromotion);
  if (!start) return { status: "unknown", date: null, remainingDays: null };
  if (lastPromotion > today) return { status: "invalid", date: null, remainingDays: null };
  const date = addCalendarMonths(lastPromotion, months);
  if (!date) return { status: "unknown", date: null, remainingDays: null };
  const remainingDays = Math.max(0, Math.ceil((parseCalendarDate(date) - parseCalendarDate(today)) / 86400000));
  return { status: remainingDays ? "pending" : "met", date, remainingDays };
}

export function numericCheck(value, minimum, maximum = Infinity) {
  if (minimum === null || value === "" || value === null || value === undefined) return "unknown";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > maximum) return "invalid";
  return number >= minimum ? "met" : "pending";
}

export function practiceSnapshot(session, completedAt) {
  if (session?.stage !== "results" || !Array.isArray(session.questionIds)) return null;
  if (!getPracticeRanks(session.config?.rank).length) return null;
  const fullPool = getQuestionPool(session.config.rank);
  const eligible = new Set(fullPool.map((question) => question.id));
  if (session.questionIds.some((id) => !eligible.has(id)) || new Set(session.questionIds).size !== session.questionIds.length) return null;
  const byId = new Map(testQuestionBank.map((question) => [question.id, question]));
  const questions = session.questionIds.map((id) => byId.get(id)).filter(Boolean);
  if (!questions.length) return null;
  const totals = summarizeTest(questions, session.answers);
  return {
    rank: session.config.rank, completedAt: completedAt ?? null,
    categories: session.config.categories, format: session.config.format,
    ...totals,
    poolSize: fullPool.length,
    fullCoverage: questions.length === fullPool.length && fullPool.every((question) => session.questionIds.includes(question.id)),
  };
}

export function throwPracticeProgress(rank, read) {
  let done = 0;
  let total = 0;
  for (const sourceRank of getPracticeRanks(rank)) {
    const value = read(`throws:checks:${sourceRank.id}`, []);
    const checked = new Set(Array.isArray(value) ? value : []);
    total += sourceRank.requirements.length;
    done += sourceRank.requirements.filter((requirement) => checked.has(requirement.id)).length;
  }
  return { done, total };
}

export function additionalRequirements(rankId) {
  const included = new Set(getPracticeRanks(rankId).map((rank) => rank.id));
  return studySections.filter((section) => included.has(section.id)).flatMap((section) => section.pages.flatMap((page) =>
    page.blocks.filter((block) => block.items && !block.heading.startsWith("Tachi Waza") && block.heading !== "Nage No Kata").map((block) => ({
      rank: section.title, heading: block.heading, page: page.number, sourceId: page.sourceId ?? "guide",
      items: block.items.filter(Boolean).map((text) => ({ id: `${section.id}:${block.heading}:${text}`, text })),
    })),
  ));
}