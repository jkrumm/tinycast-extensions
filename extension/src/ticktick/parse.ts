import * as chrono from "chrono-node";
import similarity from "similarity";
import { TickTickProject } from "./types";

export interface ParseResult {
  project: TickTickProject | null;
  dueDate: Date | null;
  priority: number; // 0=None, 1=Low, 3=Medium, 5=High
  title: string;
}

const PRIORITY_PATTERN = /\s*!(h(?:igh)?|m(?:ed(?:ium)?)?|l(?:ow)?)\b/gi;

function extractPriority(input: string): { priority: number; text: string } {
  let priority = 0;
  const text = input.replace(PRIORITY_PATTERN, (_, flag) => {
    const f = flag.toLowerCase();
    if (f.startsWith("h")) priority = 5;
    else if (f.startsWith("m")) priority = 3;
    else if (f.startsWith("l")) priority = 1;
    return "";
  });
  return { priority, text: text.replace(/\s+/g, " ").trim() };
}

const PROJECT_HASH_PATTERN = /(?:^|\s)#(\S+)/g;

function extractHashProject(
  input: string,
  projects: TickTickProject[],
): { project: TickTickProject | null; text: string } {
  let project: TickTickProject | null = null;
  const text = input.replace(PROJECT_HASH_PATTERN, (match, word) => {
    if (project) return match; // already found one
    const best = projects.reduce(
      (acc, p) => {
        const score = similarity(word.toLowerCase(), p.name.toLowerCase());
        return score > acc.score ? { score, project: p } : acc;
      },
      { score: 0.3, project: null as TickTickProject | null },
    );
    if (best.project) {
      project = best.project;
      return "";
    }
    return match;
  });
  return { project, text: text.replace(/\s+/g, " ").trim() };
}

// TickTick names a list `💼Work`: the pictograph is not part of the typed name.
const LEADING_EMOJI =
  /^(?:\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]*\u200D?)+/u;

// The guess takes only a whole list name. A similar word ("book", "fork" for
// Work) belongs to the title; `#name` is the fuzzy way.
function extractStartProject(
  input: string,
  projects: TickTickProject[],
): { project: TickTickProject | null; text: string } {
  const tokens = input.trim().split(/\s+/);
  // The longest name first, so "Home Lab" wins over "Home"
  for (let n = tokens.length; n > 0; n--) {
    const candidate = tokens.slice(0, n).join(" ").toLowerCase();
    const project = projects.find(
      (p) =>
        p.name.replace(LEADING_EMOJI, "").trim().toLowerCase() === candidate,
    );
    if (project) return { project, text: tokens.slice(n).join(" ") };
  }
  return { project: null, text: input };
}

// Not part of a longer dotted number: "1.2.3" is a version, not 1 February.
const GERMAN_DATE_PATTERN =
  /(?<!\d\.)\b(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\b(?!\.\d)/g;

// Bare weekday abbreviations that are everyday words in a title ("do the laundry",
// "sun cream"): chrono reads them as days, which would cut the word from the title.
const NOT_A_DATE = new Set([
  "mo",
  "di",
  "mi",
  "do",
  "fr",
  "sa",
  "so",
  "sat",
  "sun",
  "wed",
]);

// chrono reads "10.11.12" as a date too; the literal parser alone judges those.
const DOTTED_NUMBER = /^\d+(\.\d+)+\.?$/;

// The German read, else the English one. A read that names a day beats a bare time
// of day, which the German parser finds inside "tomorrow at 5pm".
function parseChronoDate(
  text: string,
  ref: chrono.ParsingReference,
): chrono.ParsedResult | undefined {
  const hits = [chrono.de, chrono].flatMap((parser) => {
    const hit = parser
      .parse(text, ref, { forwardDate: true })
      .find(
        (result) =>
          !NOT_A_DATE.has(result.text.toLowerCase()) &&
          !DOTTED_NUMBER.test(result.text),
      );
    return hit ? [hit] : [];
  });
  const namesDay = hits.find(
    ({ start }) => start.isCertain("day") || start.isCertain("weekday"),
  );
  return namesDay ?? hits[0];
}

// DD.MM[.YY[YY]], read before chrono. A day its month does not have ("31.04",
// "version 1.0") is skipped and the next match is read, and so is a short year
// before this one: "1.3.12" is a version.
function parseGermanDateLiteral(
  text: string,
  refDate: Date,
): { date: Date; index: number; length: number } | null {
  // Without a year the day is today's or a later one
  const startOfToday = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate(),
  );
  for (const match of text.matchAll(GERMAN_DATE_PATTERN)) {
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    let year = refDate.getFullYear();
    if (match[3]) {
      const raw = parseInt(match[3], 10);
      year = raw < 100 ? 2000 + raw : raw;
      if (match[3].length < 4 && year < refDate.getFullYear()) continue;
    }
    const candidate = new Date(year, month, day, 12, 0, 0);
    if (!match[3]) {
      if (day === 29 && month === 1) {
        // Only leap years have it: any other year would turn it into 1 March
        while (candidate.getMonth() !== month || candidate < startOfToday) {
          candidate.setFullYear(++year, month, day);
        }
      } else if (candidate < startOfToday) {
        candidate.setFullYear(year + 1);
      }
    }
    // The Date constructor rolls a day that does not exist into another month
    if (candidate.getMonth() !== month) continue;
    return { date: candidate, index: match.index, length: match[0].length };
  }
  return null;
}

export function parse(input: string, projects: TickTickProject[]): ParseResult {
  // 1. Extract priority shortcuts (!h, !m, !l)
  const { priority, text: afterPriority } = extractPriority(input);

  // 2. Extract #project (preferred) or start-of-input project match
  const hashResult = extractHashProject(afterPriority, projects);
  let project = hashResult.project;
  let titleInput = hashResult.text;

  if (!project) {
    const startResult = extractStartProject(titleInput, projects);
    project = startResult.project;
    titleInput = startResult.text;
  }

  // 3. Extract date
  const ref = { instant: new Date(), timezone: "Europe/Berlin" };

  // Try custom DD.MM[.YY] parser first
  let dueDate: Date | null = null;
  const german = parseGermanDateLiteral(titleInput, ref.instant);
  if (german) {
    dueDate = german.date;
    titleInput = (
      titleInput.slice(0, german.index) +
      titleInput.slice(german.index + german.length)
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  if (!dueDate) {
    const hit = parseChronoDate(titleInput, ref);

    if (hit) {
      dueDate = hit.start.date();
      // A time of day is not stored, so words that carry one stay in the title
      if (!hit.start.isCertain("hour")) {
        titleInput = (
          titleInput.slice(0, hit.index) +
          titleInput.slice(hit.index + hit.text.length)
        )
          .replace(/\s+/g, " ")
          .trim();
      }
    }
  }

  return { project, dueDate, priority, title: titleInput };
}
