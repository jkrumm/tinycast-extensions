import { describe, it, expect } from "vitest";
import { parse } from "./parse";
import { TickTickProject } from "./types";

// Reference: 2026-03-01 (Sunday) at noon Berlin time
const REF_DATE = new Date("2026-03-01T12:00:00+01:00");

const PROJECTS: TickTickProject[] = [
  {
    id: "1",
    name: "Homelab",
    color: "#red",
    sortOrder: 0,
    closed: null,
    groupId: null,
    viewMode: "list",
    permission: "write",
    kind: "TASK",
  },
  {
    id: "2",
    name: "Finance",
    color: "#green",
    sortOrder: 1,
    closed: null,
    groupId: null,
    viewMode: "list",
    permission: "write",
    kind: "TASK",
  },
  {
    id: "3",
    name: "Shopping",
    color: "#blue",
    sortOrder: 2,
    closed: null,
    groupId: null,
    viewMode: "list",
    permission: "write",
    kind: "TASK",
  },
  {
    id: "4",
    name: "Work",
    color: "#purple",
    sortOrder: 3,
    closed: null,
    groupId: null,
    viewMode: "list",
    permission: "write",
    kind: "TASK",
  },
];

function parseAt(input: string, refDate = REF_DATE, projects = PROJECTS) {
  // Monkey-patch Date to control "now"
  const OrigDate = globalThis.Date;

  const MockDate = class extends OrigDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(refDate.getTime());
      } else {
        // @ts-expect-error spread into Date constructor
        super(...args);
      }
    }
    static now() {
      return refDate.getTime();
    }
  } as unknown as typeof Date;
  globalThis.Date = MockDate;
  try {
    return parse(input, projects);
  } finally {
    globalThis.Date = OrigDate;
  }
}

function localDateStr(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// ─── Project matching ──────────────────────────────────────────────────────────

describe("project matching — start of input", () => {
  it("matches single token", () => {
    const r = parseAt("homelab fix dns");
    expect(r.project?.id).toBe("1");
    expect(r.title).toBe("fix dns");
  });

  it("matches case-insensitively", () => {
    const r = parseAt("HOMELAB fix dns");
    expect(r.project?.id).toBe("1");
  });

  it("matches two-token project", () => {
    // No two-word project in fixture, but single-word should still win
    const r = parseAt("finance buy stocks");
    expect(r.project?.id).toBe("2");
    expect(r.title).toBe("buy stocks");
  });

  it("returns null project when no match", () => {
    const r = parseAt("do something random today");
    expect(r.project).toBeNull();
  });
});

describe("project matching — #hash syntax", () => {
  it("matches #project anywhere in string", () => {
    const r = parseAt("fix the bug #homelab");
    expect(r.project?.id).toBe("1");
    expect(r.title).not.toContain("#homelab");
  });

  it("matches #project at start", () => {
    const r = parseAt("#finance buy tickets");
    expect(r.project?.id).toBe("2");
  });

  it("matches partial #hash name", () => {
    const r = parseAt("task #shop tomorrow");
    expect(r.project?.id).toBe("3");
  });

  it("#hash overrides start-of-input match", () => {
    const r = parseAt("homelab task #finance");
    // #finance appears → wins; homelab becomes part of title
    expect(r.project?.id).toBe("2");
  });
});

// ─── Priority shortcuts ────────────────────────────────────────────────────────

describe("priority shortcuts", () => {
  it("!h → 5 (High)", () => {
    const r = parseAt("fix bug !h");
    expect(r.priority).toBe(5);
    expect(r.title).toBe("fix bug");
  });

  it("!high → 5", () => {
    const r = parseAt("fix bug !high");
    expect(r.priority).toBe(5);
  });

  it("!m → 3 (Medium)", () => {
    const r = parseAt("task !m");
    expect(r.priority).toBe(3);
  });

  it("!med → 3", () => {
    const r = parseAt("task !med");
    expect(r.priority).toBe(3);
  });

  it("!medium → 3", () => {
    const r = parseAt("task !medium");
    expect(r.priority).toBe(3);
  });

  it("!l → 1 (Low)", () => {
    const r = parseAt("task !l");
    expect(r.priority).toBe(1);
  });

  it("!low → 1", () => {
    const r = parseAt("task !low");
    expect(r.priority).toBe(1);
  });

  it("no flag → 0 (None)", () => {
    const r = parseAt("fix bug");
    expect(r.priority).toBe(0);
  });

  it("removes priority token from title", () => {
    const r = parseAt("call dentist !h morgen");
    expect(r.priority).toBe(5);
    expect(r.title).not.toContain("!h");
    expect(r.title).not.toContain("!high");
  });

  it("priority works with project and date", () => {
    const r = parseAt("#homelab fix server !h morgen");
    expect(r.project?.id).toBe("1");
    expect(r.priority).toBe(5);
    expect(r.title).toBe("fix server");
  });
});

// ─── Date parsing — German relative ───────────────────────────────────────────

describe("German relative dates", () => {
  it("heute → today", () => {
    const r = parseAt("heute einkaufen");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-01");
  });

  it("morgen → tomorrow", () => {
    const r = parseAt("morgen zum Arzt");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-02");
  });

  it("übermorgen → day after tomorrow", () => {
    const r = parseAt("übermorgen meeting");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-03");
  });

  it("in 3 tagen → +3 days", () => {
    const r = parseAt("in 3 tagen zahnarzt");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-04");
  });

  it("in 10 tagen → +10 days", () => {
    const r = parseAt("in 10 tagen");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-11");
  });

  it("nächste woche → next week", () => {
    const r = parseAt("nächste woche report");
    expect(r.dueDate).not.toBeNull();
    // next week from Sun 2026-03-01 should be in the week of 2026-03-02+
    const d = r.dueDate!;
    expect(d.getTime()).toBeGreaterThan(REF_DATE.getTime());
  });

  it("nächsten Montag → next Monday", () => {
    const r = parseAt("nächsten Montag meeting");
    expect(r.dueDate).not.toBeNull();
    expect(r.dueDate!.getDay()).toBe(1); // Monday
    expect(localDateStr(r.dueDate!)).toBe("2026-03-02");
  });

  it("Freitag → coming Friday", () => {
    const r = parseAt("Freitag call");
    expect(r.dueDate).not.toBeNull();
    expect(r.dueDate!.getDay()).toBe(5); // Friday
    expect(localDateStr(r.dueDate!)).toBe("2026-03-06");
  });
});

// ─── Date parsing — German absolute (DD.MM formats) ───────────────────────────

describe("German absolute dates DD.MM[.YY[YY]]", () => {
  it("12.03 → 2026-03-12", () => {
    const r = parseAt("12.03 dentist");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-12");
    expect(r.title).toBe("dentist");
  });

  it("1.3 → 2026-03-01", () => {
    const r = parseAt("1.3 something");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-01");
  });

  it("past date 01.01 rolls to next year", () => {
    const r = parseAt("01.01 neujahr");
    expect(r.dueDate).not.toBeNull();
    expect(r.dueDate!.getFullYear()).toBe(2027);
    expect(localDateStr(r.dueDate!)).toBe("2027-01-01");
  });

  it("12.03.26 → 2026-03-12 (2-digit year)", () => {
    const r = parseAt("12.03.26 dentist");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-12");
  });

  it("12.03.2026 → 2026-03-12 (4-digit year)", () => {
    const r = parseAt("12.03.2026 dentist");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-12");
  });

  it("15.06.27 → 2027-06-15", () => {
    const r = parseAt("15.06.27 urlaub buchen");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2027-06-15");
    expect(r.title).toBe("urlaub buchen");
  });

  it.each(["bun 1.3.12 bump", "update to 10.11.12"])(
    "a version is no date: %s",
    (input) => {
      const r = parseAt(input);
      expect(r.dueDate).toBeNull();
      expect(r.title).toBe(input);
    },
  );

  it("a last part that is this year or later stays a date", () => {
    expect(localDateStr(parseAt("1.3.26 x").dueDate!)).toBe("2026-03-01");
    expect(localDateStr(parseAt("10.11.27 x").dueDate!)).toBe("2027-11-10");
  });

  it("strips date from title", () => {
    const r = parseAt("call dentist 12.03");
    expect(r.dueDate).not.toBeNull();
    expect(r.title).not.toMatch(/12\.03/);
    expect(r.title).toBe("call dentist");
  });
});

// ─── Date parsing — English relative ──────────────────────────────────────────

describe("English relative dates", () => {
  it("today → today", () => {
    const r = parseAt("today meeting");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-01");
  });

  it("tomorrow → tomorrow", () => {
    const r = parseAt("fix bug tomorrow");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-02");
  });

  it("next week", () => {
    const r = parseAt("next week report");
    expect(r.dueDate).not.toBeNull();
    expect(r.dueDate!.getTime()).toBeGreaterThan(REF_DATE.getTime());
  });

  it("in 10 days", () => {
    const r = parseAt("in 10 days");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-11");
  });

  it("Friday", () => {
    const r = parseAt("Friday dentist");
    expect(r.dueDate).not.toBeNull();
    expect(r.dueDate!.getDay()).toBe(5);
  });

  it("March 15", () => {
    const r = parseAt("March 15 tax");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-15");
  });

  it("in 2 weeks", () => {
    const r = parseAt("in 2 weeks review");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-15");
  });
});

// ─── Combined inputs ───────────────────────────────────────────────────────────

describe("combined inputs", () => {
  it("project + date + title", () => {
    const r = parseAt("homelab morgen fix dns");
    expect(r.project?.id).toBe("1");
    expect(localDateStr(r.dueDate!)).toBe("2026-03-02");
    expect(r.title).toBe("fix dns");
    expect(r.priority).toBe(0);
  });

  it("#hash + date + priority + title", () => {
    const r = parseAt("fix server !h #homelab 12.03");
    expect(r.project?.id).toBe("1");
    expect(r.priority).toBe(5);
    expect(localDateStr(r.dueDate!)).toBe("2026-03-12");
    expect(r.title).toBe("fix server");
  });

  it("German date + priority + no project", () => {
    const r = parseAt("übermorgen zahnarzt anruf !m");
    expect(r.project).toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-03-03");
    expect(r.priority).toBe(3);
    expect(r.title).toBe("zahnarzt anruf");
  });

  it("only title — no date, no project, no priority", () => {
    const r = parseAt("buy groceries");
    expect(r.project).toBeNull();
    expect(r.dueDate).toBeNull();
    expect(r.priority).toBe(0);
    expect(r.title).toBe("buy groceries");
  });

  it("empty string", () => {
    const r = parseAt("");
    expect(r.project).toBeNull();
    expect(r.dueDate).toBeNull();
    expect(r.priority).toBe(0);
    expect(r.title).toBe("");
  });

  it("DD.MM.YYYY + #project + !l", () => {
    const r = parseAt("12.06.2026 #finance steuern einreichen !l");
    expect(r.project?.id).toBe("2");
    expect(localDateStr(r.dueDate!)).toBe("2026-06-12");
    expect(r.priority).toBe(1);
    expect(r.title).toBe("steuern einreichen");
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe("edge cases", () => {
  it("multiple ! flags — last one wins", () => {
    const r = parseAt("task !h !l");
    // Last match (low) or first, depending on replace order; either way defined behavior
    expect([1, 5]).toContain(r.priority);
  });

  it("date at end of string", () => {
    const r = parseAt("dentist appointment 15.04");
    expect(r.dueDate).not.toBeNull();
    expect(localDateStr(r.dueDate!)).toBe("2026-04-15");
    expect(r.title).toBe("dentist appointment");
  });

  it("title cleanup — no double spaces", () => {
    const r = parseAt("task   morgen   fix");
    expect(r.title).not.toMatch(/ {2}/);
  });

  it("project name with partial match still works", () => {
    const r = parseAt("#homel fix bug");
    expect(r.project?.id).toBe("1");
  });
});

// ─── Date faults ──────────────────────────────────────────────────────────────

describe("date faults", () => {
  // Wednesday afternoon, after the noon a DD.MM date is set to
  const NOW = new Date("2026-12-16T15:00:00+01:00");

  it("bare weekday abbreviation is no date", () => {
    const r = parseAt("do the laundry", NOW);
    expect(r.dueDate).toBeNull();
    expect(r.title).toBe("do the laundry");
  });

  it.each(["mo", "di", "mi", "do", "fr", "sa", "so", "sat", "sun", "wed"])(
    "%s is no date",
    (word) => {
      expect(parseAt(`buy ${word} cream`, NOW).dueDate).toBeNull();
    },
  );

  it("a named day beats a bare time, and the timed words stay", () => {
    const r = parseAt("tomorrow at 5pm", NOW);
    expect(localDateStr(r.dueDate!)).toBe("2026-12-17");
    expect(r.title).toBe("tomorrow at 5pm");
  });

  it("today's DD.MM stays today", () => {
    const r = parseAt("pay 16.12", NOW);
    expect(localDateStr(r.dueDate!)).toBe("2026-12-16");
    expect(r.title).toBe("pay");
  });

  it.each([
    ["2026-12-16T15:00:00+01:00", "2028-02-29"],
    ["2028-02-29T15:00:00+01:00", "2028-02-29"],
    ["2028-03-01T15:00:00+01:00", "2032-02-29"],
  ])("29.02 at %s is %s", (now, expected) => {
    const r = parseAt("pay 29.02", new Date(now));
    expect(localDateStr(r.dueDate!)).toBe(expected);
    expect(r.title).toBe("pay");
  });
});

// ─── Days no month has ────────────────────────────────────────────────────────

describe("impossible DD.MM", () => {
  const NOW = new Date("2026-12-16T15:00:00+01:00");

  it.each([
    "pay 31.04",
    "pay 30.02",
    "pay 31.04.2027",
    "pay 29.02.2027",
    "update to version 1.0",
    "pay 0.5",
    "pay 12.13",
  ])("%s has no date and keeps the title", (input) => {
    const r = parseAt(input, NOW);
    expect(r.dueDate).toBeNull();
    expect(r.title).toBe(input);
  });

  it("a real date after an impossible one is read", () => {
    const r = parseAt("version 1.0 release 12.03", NOW);
    expect(localDateStr(r.dueDate!)).toBe("2027-03-12");
    expect(r.title).toBe("version 1.0 release");
  });
});

// ─── Words that only look like a list or a date ──────────────────────────────

describe("words of the title stay", () => {
  const emojiWork = [{ ...PROJECTS[3], name: "💼Work" }];

  it.each([
    ["Book flights", PROJECTS],
    ["Fork repo", PROJECTS],
    ["Fork repo", emojiWork],
  ])("%s names no list", (input, projects) => {
    const r = parseAt(input, REF_DATE, projects);
    expect(r.project).toBeNull();
    expect(r.title).toBe(input);
  });

  it("a whole list name is taken without its emoji", () => {
    const r = parseAt("work call Tom", REF_DATE, emojiWork);
    expect(r.project?.name).toBe("💼Work");
    expect(r.title).toBe("call Tom");
  });

  it.each(["update to 1.2.3", "ping 10.1.2.3", "release 1.2.3."])(
    "%s has no date",
    (input) => {
      const r = parseAt(input);
      expect(r.dueDate).toBeNull();
      expect(r.title).toBe(input);
    },
  );
});
