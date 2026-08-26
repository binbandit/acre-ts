import process from "node:process";
import { renderMarkup, stripMarkup } from "./markup.js";

export interface RendererOptions {
  readonly json: boolean;
  readonly noColor: boolean;
  readonly plain: boolean;
  readonly stdoutIsTty: boolean;
  readonly stderrIsTty: boolean;
}

export class Renderer {
  readonly #options: RendererOptions;

  public constructor(options: RendererOptions) {
    this.#options = options;
  }

  public success(markup: string): void {
    this.#writeHuman(process.stdout, markup, this.#options.stdoutIsTty);
  }

  public warning(markup: string): void {
    this.#writeHuman(process.stdout, markup, this.#options.stdoutIsTty);
  }

  public error(markup: string): void {
    this.#writeHuman(process.stderr, markup, this.#options.stderrIsTty);
  }

  public progress(markup: string): void {
    this.#writeHuman(process.stderr, markup, this.#options.stderrIsTty);
  }

  public prompt(markup: string): string {
    if (!this.#options.stdoutIsTty) return stripMarkup(markup);
    return renderMarkup(markup, {
      enabled: true,
      color: !this.#options.noColor,
      attributes: true,
      plain: this.#options.plain,
    });
  }

  public json(value: unknown, error = false): void {
    const stream = error ? process.stderr : process.stdout;
    stream.write(`${JSON.stringify(value, null, 2)}\n`);
  }

  public raw(value: string | Buffer, error = false): void {
    const stream = error ? process.stderr : process.stdout;
    stream.write(value);
  }

  public format(markup: string, stream: "stdout" | "stderr" = "stdout"): string {
    const isTty = stream === "stdout" ? this.#options.stdoutIsTty : this.#options.stderrIsTty;
    return renderMarkup(markup, {
      enabled: isTty,
      color: isTty && !this.#options.noColor,
      attributes: isTty,
      plain: this.#options.plain,
    });
  }

  #writeHuman(stream: NodeJS.WriteStream, markup: string, isTty: boolean): void {
    const rendered = renderMarkup(markup, {
      enabled: isTty,
      color: isTty && !this.#options.noColor,
      attributes: isTty,
      plain: this.#options.plain,
    });
    stream.write(rendered.endsWith("\n") ? rendered : `${rendered}\n`);
  }
}
