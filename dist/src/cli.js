#!/usr/bin/env node
import process from "node:process";
import { parseArgv } from "./core/parser.js";
import { AcreError, ExitCode, isAcreError } from "./core/errors.js";
import { createContext } from "./core/context.js";
import { renderError } from "./ui/errors.js";
import { runApplication } from "./application.js";
async function main() {
    let parsed;
    try {
        parsed = parseArgv(process.argv.slice(2));
    }
    catch (error) {
        const global = { all: false, json: process.argv.includes("--json"), noColor: process.argv.includes("--no-color"), plain: process.argv.includes("--plain") };
        const context = createContext(global);
        const acreError = isAcreError(error)
            ? error
            : new AcreError("ACRE_INTERNAL", error instanceof Error ? error.message : String(error), ExitCode.internal);
        renderError(context.renderer, acreError, global.json);
        process.exitCode = acreError.exitCode;
        return;
    }
    const context = createContext(parsed.global);
    try {
        process.exitCode = await runApplication(parsed);
    }
    catch (error) {
        const acreError = isAcreError(error)
            ? error
            : new AcreError("ACRE_INTERNAL", "Acre encountered an unexpected error.", ExitCode.internal, {}, error);
        renderError(context.renderer, acreError, parsed.global.json);
        if (!isAcreError(error) && process.env.ACRE_DEBUG === "1") {
            context.renderer.raw(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`, true);
        }
        process.exitCode = acreError.exitCode;
    }
}
await main();
//# sourceMappingURL=cli.js.map