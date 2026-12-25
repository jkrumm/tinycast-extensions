// Text from outside (host names, raw errors) going into a markdown table cell:
// no live pipes, no newlines.
export function escapeCell(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r\n?|\n/g, " ⏎ ");
}
