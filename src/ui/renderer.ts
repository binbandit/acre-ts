import process from "node:process";
import type { CommandContext } from "../core/types.js";
import { escapeMarkup, renderMarkup } from "./markup.js";

export class Renderer {
  public constructor(private readonly context: CommandContext) {}

  public line(markup = ""): void {
    process.stdout.write(`${this.format(markup, Boolean(process.stdout.isTTY))}\n`);
  }

  public error(markup = ""): void {
    process.stderr.write(`${this.format(markup, Boolean(process.stderr.isTTY))}\n`);
  }

  public json(value: unknown): void {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  }

  public raw(value: string): void {
    process.stdout.write(value);
  }

  public value(value: string): string {
    return escapeMarkup(value);
  }

  public format(markup: string, tty = true): string {
    return renderMarkup(markup, {
      color: !this.context.global.noColor && tty && !process.env.NO_COLOR,
      plain: this.context.global.plain,
    });
  }
}
