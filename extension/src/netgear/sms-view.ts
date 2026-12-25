// Markdown for the SMS detail view. Pure: no @raycast/api, so vitest can run it.

// The sender and the text come from whoever knows the router's SIM number; the
// translation comes from the on-device model, which reads that same text. Each
// one passes through here, so none can add a link, an image or HTML to the Detail.
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\[\]<>!`]/g, (c) => `\\${c}`);
}

export function smsDetailMarkdown(view: {
  sender: string;
  time: string;
  text: string;
  translation: string | null;
}): string {
  return [
    `# ${escapeMarkdown(view.sender || "Unknown")}`,
    "",
    escapeMarkdown(view.time),
    "",
    escapeMarkdown(view.text),
    ...(view.translation
      ? [
          "",
          "---",
          "",
          `**English (on-device, may be inaccurate)**`,
          "",
          escapeMarkdown(view.translation),
        ]
      : []),
  ].join("\n");
}
