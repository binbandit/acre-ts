import { createInterface } from "node:readline/promises";
import process from "node:process";
export async function confirm(renderer, question, defaultYes = false) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
        const suffix = defaultYes ? "[Y/n] " : "[y/N] ";
        const answer = await rl.question(renderer.prompt(`${question}${suffix}`));
        const normalized = answer.trim().toLowerCase();
        if (!normalized)
            return defaultYes;
        return normalized === "y" || normalized === "yes";
    }
    finally {
        rl.close();
    }
}
export async function typeToConfirm(renderer, question, expected) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
        const answer = await rl.question(renderer.prompt(question));
        return answer === expected;
    }
    finally {
        rl.close();
    }
}
//# sourceMappingURL=prompt.js.map