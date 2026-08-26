import process from "node:process";
import { renderMarkup, stripMarkup } from "./markup.js";
export class Renderer {
    #options;
    constructor(options) {
        this.#options = options;
    }
    success(markup) {
        this.#writeHuman(process.stdout, markup, this.#options.stdoutIsTty);
    }
    warning(markup) {
        this.#writeHuman(process.stdout, markup, this.#options.stdoutIsTty);
    }
    error(markup) {
        this.#writeHuman(process.stderr, markup, this.#options.stderrIsTty);
    }
    progress(markup) {
        this.#writeHuman(process.stderr, markup, this.#options.stderrIsTty);
    }
    prompt(markup) {
        if (!this.#options.stdoutIsTty)
            return stripMarkup(markup);
        return renderMarkup(markup, {
            enabled: true,
            color: !this.#options.noColor,
            attributes: true,
            plain: this.#options.plain,
        });
    }
    json(value, error = false) {
        const stream = error ? process.stderr : process.stdout;
        stream.write(`${JSON.stringify(value, null, 2)}\n`);
    }
    raw(value, error = false) {
        const stream = error ? process.stderr : process.stdout;
        stream.write(value);
    }
    format(markup, stream = "stdout") {
        const isTty = stream === "stdout" ? this.#options.stdoutIsTty : this.#options.stderrIsTty;
        return renderMarkup(markup, {
            enabled: isTty,
            color: isTty && !this.#options.noColor,
            attributes: isTty,
            plain: this.#options.plain,
        });
    }
    #writeHuman(stream, markup, isTty) {
        const rendered = renderMarkup(markup, {
            enabled: isTty,
            color: isTty && !this.#options.noColor,
            attributes: isTty,
            plain: this.#options.plain,
        });
        stream.write(rendered.endsWith("\n") ? rendered : `${rendered}\n`);
    }
}
//# sourceMappingURL=renderer.js.map