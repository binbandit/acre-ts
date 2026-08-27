const ANSI: Readonly<Record<string, string>> = {
  bold: "\u001b[1m",
  dim: "\u001b[2m",
  red: "\u001b[31m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  blue: "\u001b[34m",
  magenta: "\u001b[35m",
  cyan: "\u001b[36m",
  reset: "\u001b[0m",
};

// A closed set of tags, so anything else in a string is literal text rather than markup.
const TAG = /<(\/)?(bold|dim|red|green|yellow|blue|magenta|cyan)>/g;

export interface MarkupOptions {
  readonly color: boolean;
  readonly plain: boolean;
}

// Tiny markup layer, so command code writes <green>done</green> and never touches escape codes.
export function renderMarkup(input: string, options: MarkupOptions): string {
  // Not a terminal, or --plain. Strip the tags and emit the text underneath.
  if (!options.color || options.plain) return stripMarkup(input);

  // ANSI has no per-style reset, so closing one tag means resetting and reapplying the rest.
  const active: string[] = [];
  let output = "";
  let cursor = 0;
  for (const match of input.matchAll(TAG)) {
    const index = match.index ?? 0;
    output += input.slice(cursor, index);
    const closing = Boolean(match[1]);
    const name = match[2]!;
    if (closing) {
      // lastIndexOf, so nested tags of the same colour close innermost first.
      const position = active.lastIndexOf(name);
      if (position >= 0) active.splice(position, 1);
      output += ANSI.reset;
      for (const style of active) output += ANSI[style] ?? "";
    } else {
      active.push(name);
      output += ANSI[name] ?? "";
    }
    cursor = index + match[0].length;
  }
  output += input.slice(cursor);
  // Unclosed tags shouldn't bleed colour into whatever the shell prints next.
  if (active.length > 0) output += ANSI.reset;
  return output;
}

// For interpolated values. Branch names and paths are user data and must not be read as markup.
export function escapeMarkup(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, (character) => {
      const code = character.codePointAt(0) ?? 0;
      return `\\x${code.toString(16).padStart(2, "0")}`;
    })
    // Swapped for lookalikes rather than removed, so the value still reads correctly to a human.
    .replaceAll("<", "‹")
    .replaceAll(">", "›");
}

export function stripMarkup(value: string): string {
  return value.replace(TAG, "");
}
