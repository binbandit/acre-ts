import process from "node:process";
import type { CommandContext } from "../core/types.js";
import { escapeMarkup, renderMarkup } from "./markup.js";

// Every byte of user-facing output goes through here, so --json and --no-color only exist in one place.
export class Renderer {
  public constructor(private readonly context: CommandContext) {}

  public line(markup = ""): void {
    process.stdout.write(`${this.format(markup, Boolean(process.stdout.isTTY))}\n`);
  }

  // stderr keeps commentary out of the way when stdout is being piped somewhere.
  public error(markup = ""): void {
    process.stderr.write(`${this.format(markup, Boolean(process.stderr.isTTY))}\n`);
  }

  public json(value: unknown): void {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  }

  // No markup, no newline. For output another program is going to read.
  public raw(value: string): void {
    process.stdout.write(value);
  }

  // Wrap anything interpolated into a markup string in this. It's the escaping boundary.
  public value(value: string): string {
    return escapeMarkup(value);
  }

  public format(markup: string, tty = true): string {
    return renderMarkup(markup, {
      // Three independent ways to say no to colour, and any one of them wins.
      color: !this.context.global.noColor && tty && !process.env.NO_COLOR,
      plain: this.context.global.plain,
    });
  }
}
