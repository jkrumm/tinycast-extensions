import { describe, expect, it } from "vitest";
import { smsDetailMarkdown } from "./sms-view";

const LINK = "[a](http://example.com)";
const IMAGE = "![b](http://example.com/i.png)";
const HTML = '<img src="http://example.com/i.png">';
const HOSTILE = [LINK, IMAGE, HTML].join("\n");

const VIEW = { sender: "", time: "—", text: "", translation: null };

describe("smsDetailMarkdown", () => {
  it("escapes link, image and HTML syntax in the text", () => {
    const md = smsDetailMarkdown({ ...VIEW, sender: "+49 1", text: HOSTILE });
    expect(md).toBe(
      [
        "# +49 1",
        "",
        "—",
        "",
        "\\[a\\](http://example.com)",
        "\\!\\[b\\](http://example.com/i.png)",
        '\\<img src="http://example.com/i.png"\\>',
      ].join("\n"),
    );
    for (const line of md.split("\n")) {
      expect(line.startsWith("![")).toBe(false);
      expect(line.startsWith("<img")).toBe(false);
    }
  });

  it("escapes the sender in the heading", () => {
    const md = smsDetailMarkdown({ ...VIEW, sender: LINK, text: "hi" });
    expect(md.split("\n")[0]).toBe("# \\[a\\](http://example.com)");
  });

  it("escapes the time too, which is the router's raw string when unparseable", () => {
    const md = smsDetailMarkdown({ ...VIEW, time: LINK, text: "hi" });
    expect(md.split("\n")[2]).toBe("\\[a\\](http://example.com)");
  });

  it("names an empty sender Unknown", () => {
    const md = smsDetailMarkdown({ ...VIEW, text: "hi" });
    expect(md.split("\n")[0]).toBe("# Unknown");
  });

  it("escapes backslashes and backticks", () => {
    const md = smsDetailMarkdown({ ...VIEW, text: "a\\b `c`" });
    expect(md.split("\n").at(-1)).toBe("a\\\\b \\`c\\`");
  });

  it("escapes the translation and adds it below a rule", () => {
    const md = smsDetailMarkdown({
      ...VIEW,
      text: "hi",
      translation: IMAGE,
    });
    expect(md.split("\n").slice(-7)).toEqual([
      "hi",
      "",
      "---",
      "",
      "**English (on-device, may be inaccurate)**",
      "",
      "\\!\\[b\\](http://example.com/i.png)",
    ]);
  });

  it("leaves out the translation section when there is none", () => {
    const md = smsDetailMarkdown({ ...VIEW, text: "hi", translation: "" });
    expect(md).not.toContain("English");
  });
});
