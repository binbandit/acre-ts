import readline from "node:readline";
import process from "node:process";
import type { Renderer } from "./renderer.js";

export interface PickerRow<T> {
  readonly label: string;
  readonly detail?: string;
  readonly searchable: string;
  readonly value: T;
}

export type PickerResult<T> =
  | { readonly kind: "selected"; readonly value: T }
  | { readonly kind: "cancelled" }
  | { readonly kind: "interrupted" };

// Fuzzy-filtered list picker, drawn in place. Cancelled means "carry on without a choice".
export async function pick<T>(renderer: Renderer, title: string, rows: readonly PickerRow<T>[]): Promise<PickerResult<T>> {
  // Nothing to draw to, so callers fall back to their non-interactive path.
  if (!process.stdin.isTTY || !process.stdout.isTTY) return { kind: "cancelled" };
  readline.emitKeypressEvents(process.stdin);
  // Remember it, because we're a library here and the caller may have had raw mode on already.
  const previousRaw = process.stdin.isRaw;
  process.stdin.setRawMode?.(true);
  process.stdin.resume();
  let filter = "";
  let selected = 0;
  let linesDrawn = 0;

  const visible = (): readonly PickerRow<T>[] => {
    const needle = filter.toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => subsequence(needle, row.searchable.toLowerCase()));
  };

  // Walk up the lines we drew and erase downward, so the list redraws in place instead of scrolling.
  const clear = (): void => {
    if (linesDrawn === 0) return;
    process.stdout.write(`\u001b[${linesDrawn}A\u001b[0J`);
    linesDrawn = 0;
  };

  const draw = (): void => {
    clear();
    const current = visible();
    // Filtering can drop the row that was selected, so pull the cursor back into range.
    if (selected >= current.length) selected = Math.max(0, current.length - 1);
    const output: string[] = [`<bold>${renderer.value(title)}</bold>`, ""];
    // A 13-row window with the cursor near the middle, so the list doesn't jump around while moving.
    const windowRows = current.slice(Math.max(0, selected - 6), Math.max(0, selected - 6) + 13);
    const offset = Math.max(0, selected - 6);
    for (let index = 0; index < windowRows.length; index += 1) {
      const row = windowRows[index]!;
      const marker = offset + index === selected ? "<green>›</green>" : " ";
      output.push(`${marker} <blue>${renderer.value(row.label)}</blue>${row.detail ? `  <dim>${renderer.value(row.detail)}</dim>` : ""}`);
    }
    if (current.length === 0) output.push("  <dim>No matches</dim>");
    output.push("", `<dim>${renderer.value(filter || "Type to search")} · ↑↓ select · Enter open · Esc leave</dim>`);
    process.stdout.write(`${output.map((line) => renderer.format(line, true)).join("\n")}\n`);
    linesDrawn = output.length;
  };

  return new Promise<PickerResult<T>>((resolve) => {
    // Every exit goes through here, because leaving stdin in raw mode wrecks the user's terminal.
    const finish = (result: PickerResult<T>): void => {
      process.stdin.off("keypress", onKey);
      process.stdin.setRawMode?.(Boolean(previousRaw));
      process.stdin.pause();
      clear();
      resolve(result);
    };
    const onKey = (text: string, key: readline.Key): void => {
      const current = visible();
      // Raw mode means no automatic SIGINT, so Ctrl-C has to be handled by hand.
      if (key.ctrl && key.name === "c") return finish({ kind: "interrupted" });
      if (key.name === "escape") return finish({ kind: "cancelled" });
      // Wraps around. + length before the modulo, because JS % keeps the sign of the left operand.
      if (key.name === "up") { selected = current.length ? (selected - 1 + current.length) % current.length : 0; draw(); return; }
      if (key.name === "down") { selected = current.length ? (selected + 1) % current.length : 0; draw(); return; }
      if (key.name === "return") {
        const row = current[selected];
        if (row) finish({ kind: "selected", value: row.value });
        return;
      }
      if (key.name === "backspace") { filter = filter.slice(0, -1); selected = 0; draw(); return; }
      // Anything printable extends the filter. >= " " keeps control characters out.
      if (!key.ctrl && !key.meta && text && text >= " ") { filter += text; selected = 0; draw(); }
    };
    process.stdin.on("keypress", onKey);
    draw();
  });
}

// Substring first, then a scattered-letter match, so "fbr" finds "feature/branch".
function subsequence(needle: string, haystack: string): boolean {
  if (haystack.includes(needle)) return true;
  let index = 0;
  for (const character of haystack) {
    if (character === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return false;
}
