import { testRanks } from "./practice-test-content.js";
import { getSourceUrl } from "./content-sources.js";
import { promotionPolicy, timeInGrade, numericCheck, practiceSnapshot, throwPracticeProgress, additionalRequirements, todayDate } from "./readiness-content.js";

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
const labels = { unknown: "Not recorded", invalid: "Check entry", pending: "Below minimum", met: "Recorded minimum met", confirm: "Confirm with Sensei" };

function sourceLink(source) {
  if (!source) return node("span", "Requirement unavailable");
  const link = node("a", `PDF page ${source.page}`, "source-link");
  link.href = `${getSourceUrl(source.sourceId)}#page=${source.page}`;
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

function checkRow(id, title, status, detail, source) {
  const row = node("div", undefined, "readiness-check");
  row.id = id;
  row.dataset.status = status;
  const heading = node("div", undefined, "readiness-check-heading");
  heading.append(node("h4", title), node("span", labels[status], "readiness-status"));
  row.append(heading, node("p", detail), sourceLink(source));
  return row;
}

function latestPractice(rank, storage) {
  const history = storage.read("test:latest-results", {});
  if (history?.[rank]) return history[rank];
  const current = storage.read("test:session", null);
  if (current?.config?.rank !== rank) return null;
  return practiceSnapshot(current, current.completedAt);
}

export function createPromotionReadiness({ container, chapters, storage, onOpenTest, onOpenThrows }) {
  const saved = storage.read("readiness:state", {});
  const validRank = (rank) => testRanks.some((entry) => entry.id === rank);
  const state = {
    rank: validRank(saved?.rank) ? saved.rank : "rokyu",
    profiles: saved?.profiles && typeof saved.profiles === "object" && !Array.isArray(saved.profiles) ? saved.profiles : {},
  };
  container.innerHTML = `
    <div class="readiness-settings"><label>Target rank<select id="readiness-rank"></select></label><p id="readiness-rank-detail"></p></div>
    <div class="readiness-summary"><h2 id="readiness-summary-title">Promotion preparation</h2><p id="readiness-summary-detail"></p><p class="readiness-disclaimer">These are preparation records, not promotion approval. Wichita Judo Sensei determines testing eligibility and promotion.</p></div>
    <div class="readiness-layout">
      <section class="readiness-profile" aria-labelledby="readiness-profile-title">
        <h3 id="readiness-profile-title">Current promotion cycle</h3>
        <form id="readiness-form">
          <label><span id="readiness-date-label">Last promotion date</span><input id="readiness-date" name="lastPromotion" type="date" /></label>
          <label>Points earned since last promotion<input id="readiness-points" name="points" type="number" min="0" step="0.5" inputmode="decimal" /></label>
          <label>Pre-test classes attended<input id="readiness-classes" name="classes" type="number" min="0" step="1" inputmode="numeric" /></label>
          <h3>Official assessment records</h3>
          <label>Written exam score (%)<input id="readiness-written" name="written" type="number" min="0" max="100" step="0.1" inputmode="decimal" /></label>
          <label>Practical assessment average (out of 4)<input id="readiness-practical" name="practical" type="number" min="0" max="4" step="0.1" inputmode="decimal" /></label>
        </form>
        <p class="readiness-disclaimer">Enter official results only after assessment. Points and time in grade restart after each promotion.</p>
      </section>
      <section class="readiness-checks" aria-labelledby="readiness-checks-title"><h3 id="readiness-checks-title">Minimum requirements</h3><div id="readiness-check-list"></div></section>
    </div>
    <section class="readiness-practice" aria-labelledby="readiness-practice-title"><div class="readiness-section-heading"><h3 id="readiness-practice-title">Practice preparation</h3><button id="readiness-test" class="outline-button" type="button">Practice Test</button><button id="readiness-throws" class="outline-button" type="button">Throw Guide</button></div><div id="readiness-practice-result"></div><div id="readiness-throw-result"></div></section>
    <section class="readiness-skills" aria-labelledby="readiness-skills-title"><div class="readiness-section-heading"><h3 id="readiness-skills-title">Additional technique preparation</h3><output id="readiness-skills-progress"></output></div><p class="readiness-disclaimer">Self-reported practice, including lower-rank requirements. Checks do not replace the practical assessment.</p><div id="readiness-skill-groups"></div></section>`;
  const find = (id) => container.querySelector(`#${id}`);
  for (const rank of testRanks) {
    const option = node("option", `${rank.title} - ${rank.detail.replace("Senior ", "")}`);
    option.value = rank.id;
    find("readiness-rank").append(option);
  }
  function profile() {
    const value = state.profiles[state.rank];
    if (!value || typeof value !== "object" || Array.isArray(value)) state.profiles[state.rank] = {};
    return state.profiles[state.rank];
  }
  function persist() { storage.write("readiness:state", state); }
  function renderMinimums() {
    const value = profile();
    const policy = promotionPolicy(state.rank);
    const time = timeInGrade(value.lastPromotion, policy.months);
    const conflict = policy.alternateMonths !== null && policy.alternateMonths !== policy.months;
    let timeDetail = policy.months === null ? "The time-in-grade requirement needs source review." : `Minimum: ${policy.months} calendar months.`;
    const remaining = time.remainingDays ? ` ${time.remainingDays} days remaining.` : "";
    if (time.date) timeDetail += ` Minimum date: ${time.date}.${remaining}`;
    if (time.status === "invalid") timeDetail = "The last promotion date cannot be in the future.";
    if (conflict) timeDetail += ` The promotion record lists ${policy.alternateMonths} months. Confirm the applicable requirement with Sensei.`;
    const classStatus = value.classes && !Number.isInteger(Number(value.classes)) ? "invalid" : numericCheck(value.classes, policy.classes);
    const checks = [
      ["readiness-time-check", "Time in grade", conflict ? "confirm" : time.status, timeDetail, policy.timeSource],
      ["readiness-points-check", "Promotion points", numericCheck(value.points, policy.points), `Minimum: ${policy.points ?? "unavailable"} points since the last promotion.`, policy.pointsSource],
      ["readiness-classes-check", "Pre-test classes", classStatus, `Required: ${policy.classes ?? "unavailable"} pre-test classes after selection for testing.`, policy.timeSource],
      ["readiness-written-check", "Official written exam", numericCheck(value.written, policy.writtenMinimum, 100), `Minimum: ${policy.writtenMinimum ?? "unavailable"}%. Practice Test scores are not official exam results.`, policy.rulesSource],
      ["readiness-practical-check", "Official practical assessment", numericCheck(value.practical, policy.practicalMinimum, 4), `Minimum average: ${policy.practicalMinimum ?? "unavailable"} out of 4.`, policy.rulesSource],
    ];
    find("readiness-check-list").replaceChildren(...checks.map((check) => checkRow(...check)));
    if (conflict) find("readiness-time-check").append(sourceLink(policy.recordSource));
    const met = checks.filter((check) => check[2] === "met").length;
    find("readiness-summary-title").textContent = met === checks.length ? "Recorded minimums met" : "Promotion preparation";
    find("readiness-summary-detail").textContent = `${met} of ${checks.length} recorded minimum requirements met for ${policy.title}. Sensei confirmation is still required.`;
  }
  function renderPractice() {
    const latest = latestPractice(state.rank, storage);
    const result = find("readiness-practice-result");
    result.replaceChildren(node("h4", "Latest practice score"));
    if (latest && typeof latest.score === "number") {
      result.append(node("strong", `${latest.score}%`, "readiness-score"));
      const date = latest.completedAt ? new Date(latest.completedAt).toLocaleDateString() : "Date unavailable";
      result.append(node("p", `${date} / ${latest.correct} of ${latest.scored} scored questions recalled`));
      result.append(node("p", `${latest.total} of ${latest.poolSize} rank-pool questions / ${latest.fullCoverage ? "Full rank coverage" : "Partial coverage"} / ${latest.unanswered} unassessed / ${latest.format === "written" ? "Written recall" : "Mixed format"}`));
      const threshold = promotionPolicy(state.rank).writtenMinimum;
      result.append(node("p", threshold === null ? "Written-exam benchmark unavailable." : `Practice benchmark: ${threshold}%. This result is not an official written exam.`, "readiness-disclaimer"));
      if (profile().lastPromotion && latest.completedAt?.slice(0, 10) < profile().lastPromotion) result.append(node("p", "This result predates the current promotion cycle.", "source-note"));
    } else result.append(node("p", "No completed practice test recorded for this target rank.", "source-blank"));
    const progress = throwPracticeProgress(state.rank, storage.read);
    find("readiness-throw-result").replaceChildren(node("h4", "Throw practice"), node("strong", `${progress.done} / ${progress.total}`, "readiness-score"), node("p", "Selected rank and all lower ranks. Practice checks are not assessment results.", "readiness-disclaimer"));
  }
  function renderSkills() {
    const groups = additionalRequirements(state.rank);
    const checks = new Set(Array.isArray(profile().skills) ? profile().skills : []);
    function updateCount() {
      const items = groups.flatMap((group) => group.items);
      find("readiness-skills-progress").textContent = `${items.filter((item) => checks.has(item.id)).length} / ${items.length} practiced`;
    }
    find("readiness-skill-groups").replaceChildren(...groups.map((group) => {
      const details = node("details");
      details.append(node("summary", `${group.rank} / ${group.heading}`), sourceLink(group));
      for (const item of group.items) {
        const label = node("label", undefined, "readiness-skill");
        const input = node("input");
        input.type = "checkbox";
        input.checked = checks.has(item.id);
        input.addEventListener("change", () => {
          if (input.checked) checks.add(item.id); else checks.delete(item.id);
          profile().skills = [...checks]; persist(); updateCount();
        });
        label.append(input, node("span", item.text));
        details.append(label);
      }
      return details;
    }));
    updateCount();
  }
  function render() {
    const value = profile();
    find("readiness-rank").value = state.rank;
    find("readiness-rank-detail").textContent = promotionPolicy(state.rank).detail;
    find("readiness-date-label").textContent = state.rank === "rokyu" ? "Training start date" : "Last promotion date";
    find("readiness-date").max = todayDate();
    for (const input of find("readiness-form").querySelectorAll("input")) input.value = value[input.name] ?? "";
    renderMinimums(); renderPractice(); renderSkills();
    chapters.replaceChildren(...testRanks.map((rank) => {
      const button = node("button", rank.title, `chapter ${rank.id === state.rank ? "selected" : ""}`);
      button.addEventListener("click", () => { state.rank = rank.id; persist(); render(); });
      return button;
    }));
    document.getElementById("contents-title").textContent = "TARGET RANK";
    document.getElementById("chapter-count").textContent = String(testRanks.length);
  }
  find("readiness-rank").addEventListener("change", (event) => { state.rank = event.target.value; persist(); render(); });
  find("readiness-form").addEventListener("submit", (event) => event.preventDefault());
  find("readiness-form").addEventListener("change", (event) => { profile()[event.target.name] = event.target.value; persist(); renderMinimums(); renderPractice(); });
  find("readiness-test").addEventListener("click", onOpenTest);
  find("readiness-throws").addEventListener("click", onOpenThrows);
  return {
    show: render,
    reset() {
      if (!storage.remove("readiness:state")) return false;
      state.rank = "rokyu"; state.profiles = {}; render(); return true;
    },
  };
}