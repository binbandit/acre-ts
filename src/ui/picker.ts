import process from "node:process";
import readline from "node:readline";
import type { Renderer } from "./renderer.js";

export interface PickerRow<T> {
  readonly value: T;
  readonly primary: string;
  readonly secondary?: string;
  readonly current?: boolean;
}

export type PickerResult<T> =
  | { readonly kind: "selected"; readonly value: T }
  | { readonly kind: "cancelled" }
  | { readonly kind: "interrupted" };

export async function pickOne<T>(
  renderer: Renderer,
  title: string,
  action: string,
  rows: readonly PickerRow<T>[],
): Promise<PickerResult<T>> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return { kind: "cancelled" };
  if (rows.length === 0) return { kind: "cancelled" };

  readline.emitKeypressEvents(process.stdin);
  const input = process.stdin;
  const priorRaw = input.isRaw;
  input.setRawMode?.(true);
  input.resume();

  let filter = "";
  let selectedIndex = 0;
  let renderedLines = 0;

  const filteredRows = (): readonly PickerRow<T>[] => {
    const needle = filter.toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => `${row.primary} ${row.secondary ?? ""}`.toLowerCase().includes(needle));
  };

  const clear = (): void => {
    if (renderedLines === 0) return;
    process.stdout.write(`\u001b[${renderedLines}F\u001b[J`);
    renderedLines = 0;
  };

  const draw = (): void => {
    clear();
    const visible = filteredRows();
    if (selectedIndex >= visible.length) selectedIndex = Math.max(0, visible.length - 1);
    const lines: string[] = [renderer.format(`<bold>${title}</bold>`), ""];
    if (visible.length === 0) {
      lines.push("  No matching worktrees");
    } else {
      for (const [index, row] of visible.entries()) {
        const marker = index === selectedIndex ? "›" : " ";
        const primary = index === selectedIndex ? `<bold><blue>${escape(row.primary)}</blue></bold>` : `<blue>${escape(row.primary)}</blue>`;
        const secondary = row.secondary ? `  <dim>${escape(row.secondary)}</dim>` : "";
        const current = row.current ? "  <dim>here</dim>" : "";
        lines.push(renderer.format(`${marker} ${primary}${secondary}${current}`));
      }
    }
    lines.push("", renderer.format(`  <dim>${filter || "type to filter"} · ↑↓ select · enter ${action} · esc cancel</dim>`));
    process.stdout.write(`${lines.join("\n")}\n`);
    renderedLines = lines.length;
  };

  return new Promise<PickerResult<T>>((resolve) => {
    const finish = (result: PickerResult<T>): void => {
      input.off("keypress", onKeypress);
      input.setRawMode?.(Boolean(priorRaw));
      input.pause();
      clear();
      resolve(result);
    };

    const onKeypress = (text: string, key: readline.Key): void => {
      const visible = filteredRows();
      if (key.ctrl && key.name === "c") {
        finish({ kind: "interrupted" });
        return;
      }
      if (key.name === "escape") {
        finish({ kind: "cancelled" });
        return;
      }
      if (key.name === "up") {
        selectedIndex = visible.length === 0 ? 0 : (selectedIndex - 1 + visible.length) % visible.length;
        draw();
        return;
      }
      if (key.name === "down") {
        selectedIndex = visible.length === 0 ? 0 : (selectedIndex + 1) % visible.length;
        draw();
        return;
      }
      if (key.name === "return") {
        const row = visible[selectedIndex];
        if (row) finish({ kind: "selected", value: row.value });
        return;
      }
      if (key.name === "backspace") {
        filter = filter.slice(0, -1);
        selectedIndex = 0;
        draw();
        return;
      }
      if (!key.ctrl && !key.meta && text && text >= " ") {
        filter += text;
        selectedIndex = 0;
        draw();
      }
    };

    input.on("keypress", onKeypress);
    draw();
  });
}

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
