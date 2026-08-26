const ansi = {
  reset: "\u001b[0m",
  bold: "\u001b[1m",
  dim: "\u001b[2m",
  underline: "\u001b[4m",
  red: "\u001b[31m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  blue: "\u001b[34m",
  magenta: "\u001b[35m",
  cyan: "\u001b[36m",
} as const;

type TagName = keyof typeof ansi;

const supportedTags = new Set<TagName>([
  "bold",
  "dim",
  "underline",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
]);

export interface MarkupOptions {
  readonly enabled: boolean;
  readonly color: boolean;
  readonly attributes: boolean;
  readonly plain: boolean;
}

export function escapeMarkup(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function stripMarkup(input: string): string {
  return decodeEntities(input.replace(/<\/?(?:bold|dim|underline|red|green|yellow|blue|cyan|magenta)>/g, ""));
}

export function renderMarkup(input: string, options: MarkupOptions): string {
  if (!options.enabled || options.plain) return plainSymbols(stripMarkup(input), options.plain);

  const stack: TagName[] = [];
  let output = "";
  let cursor = 0;
  const tagPattern = /<\/?([a-z]+)>/g;
  for (const match of input.matchAll(tagPattern)) {
    const index = match.index ?? 0;
    output += decodeEntities(input.slice(cursor, index));
    cursor = index + match[0].length;

    const name = match[1] as TagName;
    if (!supportedTags.has(name)) {
      output += match[0];
      continue;
    }

    const closing = match[0].startsWith("</");
    if (!closing) {
      stack.push(name);
      output += sequenceFor(name, options);
      continue;
    }

    const top = stack.pop();
    if (top !== name) {
      return plainSymbols(stripMarkup(input), options.plain);
    }
    output += ansi.reset;
    for (const active of stack) output += sequenceFor(active, options);
  }
  output += decodeEntities(input.slice(cursor));
  if (stack.length > 0) output += ansi.reset;
  return plainSymbols(output, options.plain);
}

function sequenceFor(tag: TagName, options: MarkupOptions): string {
  const isAttribute = tag === "bold" || tag === "dim" || tag === "underline";
  if (isAttribute) return options.attributes ? ansi[tag] : "";
  return options.color ? ansi[tag] : "";
}

function decodeEntities(value: string): string {
  return value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

function plainSymbols(value: string, plain: boolean): string {
  if (!plain) return value;
  return value
    .replaceAll("→", "->")
    .replaceAll("●", "*")
    .replaceAll("◉", ">")
    .replaceAll("·", "-")
    .replaceAll("✓", "OK")
    .replaceAll("✗", "X")
    .replaceAll("…", "...");
}
