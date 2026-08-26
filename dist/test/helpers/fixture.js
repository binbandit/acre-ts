import { mkdtemp, mkdir, rm, writeFile, chmod } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
export const acreExecutable = fileURLToPath(new URL("../../src/cli.js", import.meta.url));
export async function createGitFixture(name = "repo") {
    const root = await mkdtemp(path.join(os.tmpdir(), "acre-test-"));
    const home = path.join(root, "home");
    const runtime = path.join(root, "runtime");
    const remote = path.join(root, "remote.git");
    const repo = path.join(root, name);
    await mkdir(home, { recursive: true });
    await mkdir(runtime, { recursive: true, mode: 0o700 });
    runChecked("git", ["init", "--bare", "--initial-branch=main", remote], root);
    runChecked("git", ["init", "--initial-branch=main", repo], root);
    runChecked("git", ["config", "user.email", "acre-tests@example.com"], repo);
    runChecked("git", ["config", "user.name", "Acre Tests"], repo);
    await mkdir(path.join(repo, "src", "deep"), { recursive: true });
    await writeFile(path.join(repo, "README.md"), "# Fixture\n", "utf8");
    await writeFile(path.join(repo, "src", "deep", "file.txt"), "hello\n", "utf8");
    runChecked("git", ["add", "."], repo);
    runChecked("git", ["commit", "-m", "Initial commit"], repo);
    runChecked("git", ["remote", "add", "origin", remote], repo);
    runChecked("git", ["push", "-u", "origin", "main"], repo);
    const env = {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        XDG_CONFIG_HOME: path.join(home, ".config"),
        XDG_STATE_HOME: path.join(home, ".local", "state"),
        XDG_RUNTIME_DIR: runtime,
        NO_COLOR: "1",
        TERM: "dumb",
        GIT_TERMINAL_PROMPT: "0",
    };
    return {
        root,
        home,
        runtime,
        remote,
        repo,
        env,
        runAcre(args, cwd = repo, extraEnv = {}) {
            const result = spawnSync(process.execPath, [acreExecutable, ...args], {
                cwd,
                env: { ...env, ...extraEnv },
                encoding: "utf8",
            });
            return normalize(result);
        },
        git(args, cwd = repo) {
            return runChecked("git", args, cwd, env);
        },
        async cleanup() {
            await rm(root, { recursive: true, force: true });
        },
    };
}
export async function makeExecutable(file, content) {
    await writeFile(file, content, "utf8");
    if (process.platform !== "win32")
        await chmod(file, 0o755);
}
export function runChecked(executable, args, cwd, env = process.env) {
    const result = spawnSync(executable, [...args], { cwd, env, encoding: "utf8" });
    if (result.status !== 0) {
        throw new Error([
            `${executable} ${args.join(" ")} failed with ${result.status ?? "no status"}`,
            String(result.stdout ?? ""),
            String(result.stderr ?? ""),
        ].filter(Boolean).join("\n"));
    }
    return String(result.stdout ?? "").trim();
}
function normalize(result) {
    if (result.error)
        throw result.error;
    return {
        status: result.status ?? 1,
        stdout: String(result.stdout ?? ""),
        stderr: String(result.stderr ?? ""),
    };
}
//# sourceMappingURL=fixture.js.map