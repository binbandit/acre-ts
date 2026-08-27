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

const TAG = /<(\/)?(bold|dim|red|green|yellow|blue|magenta|cyan)>/g;

export interface MarkupOptions {
  readonly color: boolean;
  readonly plain: boolean;
}

export function renderMarkup(input: string, options: MarkupOptions): string {
  if (!options.color || options.plain) return stripMarkup(input);

  const active: string[] = [];
  let output = "";
  let cursor = 0;
  for (const match of input.matchAll(TAG)) {
    const index = match.index ?? 0;
    output += input.slice(cursor, index);
    const closing = Boolean(match[1]);
    const name = match[2]!;
    if (closing) {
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
  if (active.length > 0) output += ANSI.reset;
  return output;
}

export function escapeMarkup(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, (character) => {
      const code = character.codePointAt(0) ?? 0;
      return `\\x${code.toString(16).padStart(2, "0")}`;
    })
    .replaceAll("<", "‹")
    .replaceAll(">", "›");
}

export function stripMarkup(value: string): string {
  return value.replace(TAG, "");
}
