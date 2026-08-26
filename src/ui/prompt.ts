import { createInterface } from "node:readline/promises";
import process from "node:process";
import type { Renderer } from "./renderer.js";

export async function confirm(
  renderer: Renderer,
  question: string,
  defaultYes = false,
): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? "[Y/n] " : "[y/N] ";
    const answer = await rl.question(renderer.prompt(`${question}${suffix}`));
    const normalized = answer.trim().toLowerCase();
    if (!normalized) return defaultYes;
    return normalized === "y" || normalized === "yes";
  } finally {
    rl.close();
  }
}

export async function typeToConfirm(
  renderer: Renderer,
  question: string,
  expected: string,
): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(renderer.prompt(question));
    return answer === expected;
  } finally {
    rl.close();
  }
}
