import { generateCompletion, generateShellInit } from "../shell/generator.js";
export function commandShellInit(context, shell) {
    const output = generateShellInit(shell);
    context.renderer.raw(output.endsWith("\n") ? output : `${output}\n`);
    return 0;
}
export function commandCompletion(context, shell) {
    const output = generateCompletion(shell);
    context.renderer.raw(output.endsWith("\n") ? output : `${output}\n`);
    return 0;
}
//# sourceMappingURL=shell.js.map