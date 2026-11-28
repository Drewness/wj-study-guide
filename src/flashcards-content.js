import { getQuestionPool } from "./practice-test-content.js";
import { getMultiSelectDefinition } from "./practice-test-multiselect.js";

const reversedRows = new Set(["sankyu:vocabulary:14:0:2", "sankyu:vocabulary:14:0:5"]);

export function getPronunciation(value) {
  if (!value) return "";
  const pronunciations = {
    "kyotsuke": "KYOH-TSOO-KEH",
    "rei": "RAY",
    "hajime": "HA-JEE-MEH",
    "matte": "MAT-TEH",
    "dojo": "DOH-JOH",
    "sensei": "SEN-SAY",
    "seiza": "SAY-ZAH",
    "anza": "AHN-ZAH",
    "tsugi ashi": "SOO-GEE AH-SHEE",
    "ayumi ashi": "AH-YOO-MEE AH-SHEE",
    "judogi": "JOO-DOH-GEE",
    "judoka": "JOO-DOH-KAH",
    "tori": "TOH-REE",
    "uke": "OO-KEH",
    "hidari": "HEE-DAH-REE",
    "ukemi": "OO-KEH-MEE",
    "ushiro ukemi": "OO-SHEE-ROH OO-KEH-MEE",
    "zempo kaiten ukemi": "ZEN-POH KYE-TEN OO-KEH-MEE",
    "randori": "RAHN-DOH-REE",
    "kata": "KAH-TAH",
    "shiai": "SHEE-EYE",
    "tatame": "TAH-TAH-MEH",
    "osae komi": "OH-SAH-EH KO-MEE",
    "toketa": "TOH-KEH-TAH",
    "ippon": "EEP-PON",
    "waza-ari": "WAH-ZAH AH-REE",
    "yuko": "YOO-KOH",
    "sore made": "SOH-REH MA-DEH",
    "rokyu": "ROH-KYOO",
    "migi": "MEE-GEE",
    "shido": "SHEE-DOH",
    "hansokumake": "HAN-SOH-KOO-MAH-KEH",
    "hantai": "HAN-TIE",
    "sono mama": "SOH-NOH MA-MAH",
    "yoshi": "YOH-SHEE",
    "shizen hontai": "SHEE-ZEN HON-TIE",
    "jigo hontai": "JEE-GOH HON-TIE",
    "kuzushi": "KOO-ZOO-SHEE",
    "tsukuri": "TSOO-KOO-REE",
    "kake": "KAH-KEH",
    "nage waza": "NAH-GEH WAH-ZAH",
    "gokyu": "GOH-KYOO",
    "hai": "HIE",
    "onegaishimasu": "OH-NEH-GAH-ee-SHEE-MAH-SOO",
    "te": "TEH",
    "te waza": "TEH WAH-ZAH",
    "ashi": "AH-SHEE",
    "ashi waza": "AH-SHEE WAH-ZAH",
    "o": "OH",
    "ko": "KOH",
    "goshi or koshi": "GOH-SHEE or KO-SHEE",
    "koshi waza": "KO-SHEE WAH-ZAH",
    "soto": "SOH-TOH",
    "uchi": "OO-CHEE",
    "ki": "KEE",
    "kiai": "KEE-EYE",
    "iie": "EE-EH",
    "domo arigatou gozaimasu": "DOH-MOH AH-REE-GAH-TOH GOH-ZAH-ee-MAH-SOO",
    "budo": "BOO-DOH",
    "hiza": "HEE-ZAH",
    "zarei": "ZAH-REH-ee",
    "ritsurei": "REET-SOO-RAY",
    "shime/jime": "SHEE-MEH / JEE-MEH",
    "shime waza": "SHEE-MEH WAH-ZAH",
    "gatame": "GAH-TAH-MEH",
    "do": "DOH",
    "judo": "JOO-DOH",
    "jujutsu": "JOO-JOOT-SOO",
    "tokui waza": "TOH-KOO-ee WAH-ZAH",
    "guruma": "GOO-ROO-MAH",
    "yoko or shiho": "YOH-KOH or SHEE-HOH",
    "osaekomi waza": "OH-SAH-EH-KOH-MEE WAH-ZAH",
    "newaza": "NEH-WAH-ZAH",
    "kansetsu waza": "KAN-SEH-TSOO WAH-ZAH",
    "kyu": "KYOO",
    "dan": "DAHN",
    "yudansha": "YOO-DAN-SHAH",
    "mudansha": "MOO-DAN-SHAH",
    "yudanshakai": "YOO-DAN-SHAH-KYE",
    "uchi komi": "OO-CHEE KOH-MEE",
    "bushido": "BOO-SHEE-DOH",
    "yonkyu": "YON-KYOO",
    "nage komi": "NAH-GEH KOH-MEE",
    "happo no kuzushi": "HAP-POH NOH KOO-ZOO-SHEE",
    "sankyu": "SAN-KYOO",
    "nikyu": "NEE-KYOO",
    "ikkyu": "EEK-KYOO",
    "mokuso": "MOH-KOO-SOH",
    "obi": "OH-BEE",
    "uwagi": "OO-WAH-GEE",
    "zubon": "ZOO-BON",
    "sode": "SOH-DEH",
    "eri": "EH-REE",
    "nami": "NAH-MEE",
    "gyaku": "GYAH-KOO",
    "juji": "JOO-JEE",
    "ude": "OO-DEH",
    "taiso": "TIE-SOH",
    "junbi undo": "JOON-BEE OON-DOH",
    "shumatsu undo": "SHOO-MAT-SOO OON-DOH",
    "kuzure": "KOO-ZOO-REH",
    "kaeshi waza": "KAH-EH-SHEE WAH-ZAH",
    "shiho": "SHEE-HOH",
    "kumi kata": "KOO-MEE KAH-TAH",
    "gokyo no waza": "GOH-KYOH NOH WAH-ZAH",
    "shinmesho no waza": "SHIN-MEH-SHOH NOH WAH-ZAH",
    "batsugun": "BAT-SOO-GOON",
    "tachi waza": "TAH-CHEE WAH-ZAH",
    "sutemi waza": "SOO-TEH-MEE WAH-ZAH",
    "ma sutemi waza": "MAH SOO-TEH-MEE WAH-ZAH",
    "wake": "WAH-KEH",
    "maitta": "MYE-TAH",
    "yoko sutemi waza": "YOH-KOH SOO-TEH-MEE WAH-ZAH",
    "atemi waza": "AH-TEH-MEE WAH-ZAH",
    "shodan": "SHOH-DAHN",
    "nidan": "NEE-DAHN",
    "sandan": "SAN-DAHN",
    "yondan": "YON-DAHN",
    "godan": "GOH-DAHN",
    "rokudan": "ROH-KOO-DAHN",
    "shichidan": "SHEE-CHEE-DAHN",
    "hachidan": "HAH-CHEE-DAHN",
    "kudan": "KOO-DAHN",
    "judan": "JOO-DAHN",
    "junidan": "JOO-NEE-DAHN",
    "shihan": "SHEE-HAN",
    "nage no kata": "NAH-GEH NOH KAH-TAH",
    "katame no kata": "KAH-TAH-MEH NOH KAH-TAH",
    "ju no kata": "JOO NOH KAH-TAH",
    "goshinjitsu no kata": "GOH-SHEEN-JEET-SOO NOH KAH-TAH",
    "joshi goshinho kata": "JOH-SHEE GOH-SHEEN-HOH KAH-TAH",
    "kimi no kata": "KEE-MEE NOH KAH-TAH",
    "koshiki no kata": "KOH-SHEE-KEE NOH KAH-TAH",
    "itsutsu no kata": "EET-SOO-TSOO NOH KAH-TAH",
    "gachi / kachi": "GAH-CHEE / KAH-CHEE",
    "make": "MAH-KEH",
    "fusen gachi": "FOO-SEN GAH-CHEE",
    "kiken gachi": "KEE-KEN GAH-CHEE",
    "ai yotsu": "AH-ee YOHT-SOO",
    "kenka yotsu": "KEN-KAH YOHT-SOO",
    "kinsa": "KEEN-SAH",
    "kohaku shiai": "KOH-HAH-KOO SHEE-EYE",
    "katate": "KAH-TAH-TEH",
    "ryote": "RYOH-TEH",
    "morote": "MOH-ROH-TEH",
    "sukashi": "SOO-KAH-SHEE",
    "tai": "TIE",
    "garami": "GAH-RAH-MEE",
    "shimpan": "SHIM-PAN",
    "uki": "OO-KEE",
    "tentori shiai": "TEN-TOH-REE SHEE-EYE",
    "kappo": "KAP-POH",
    "shiaijo": "SHEE-EYE-JOH",
    "hikite": "HEE-KEE-TEH",
    "tsurite": "TSOO-REE-TEH",
    "hairi kata": "HA-ee-REE KAH-TAH",
    "sokuteiki": "SOH-KOO-TAY-KEE",
    "tsuri": "TSOO-REE",
    "komi": "KOH-MEE",
    "jikan": "JEH-KAHN",
    "kime": "KEE-MEH",
    "otoshi": "OH-TOH-SHEE",
    "mata": "MAH-TAH",
    "tai sabaki": "TIE SAH-BAH-KEE",
  };
  const normalized = value.trim().toLowerCase();
  return pronunciations[normalized] ?? "";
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
  if (question.id === "nikyu:general:16:0:4") return ["Dangerous techniques", "Those only using muscle"];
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
