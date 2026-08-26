import { chmod, writeFile } from "node:fs/promises";
export const directiveVersion = "acre-directive-v1";
export async function writeCdDirective(target, pathValue) {
    await writeDirective(target, [directiveVersion, "cd", pathValue]);
}
export async function writeResumeDirective(target, safePath, token) {
    await writeDirective(target, [directiveVersion, "resume-after-cd", safePath, token]);
}
async function writeDirective(target, fields) {
    const data = Buffer.from(`${fields.join("\0")}\0`, "utf8");
    await writeFile(target, data, { mode: 0o600 });
    if (process.platform !== "win32")
        await chmod(target, 0o600).catch(() => undefined);
}
//# sourceMappingURL=directives.js.map