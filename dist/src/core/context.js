import process from "node:process";
import { Renderer } from "../ui/renderer.js";
export function createContext(global) {
    const outputMode = global.json ? "json" : "human";
    const interactive = !global.json && Boolean(process.stdin.isTTY && process.stdout.isTTY);
    const shellBridge = {
        active: Boolean(process.env.ACRE_DIRECTIVE_FILE && process.env.ACRE_SHELL_SESSION_ID),
        directiveFile: process.env.ACRE_DIRECTIVE_FILE,
        sessionId: process.env.ACRE_SHELL_SESSION_ID,
    };
    return {
        global,
        outputMode,
        interactive,
        cwd: process.cwd(),
        env: process.env,
        renderer: new Renderer({
            json: global.json,
            noColor: global.noColor,
            plain: global.plain,
            stdoutIsTty: Boolean(process.stdout.isTTY),
            stderrIsTty: Boolean(process.stderr.isTTY),
        }),
        shellBridge,
    };
}
//# sourceMappingURL=context.js.map