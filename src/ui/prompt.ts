import { createInterface } from "node:readline/promises";
import process from "node:process";
import type { Renderer } from "./renderer.js";

// Callers must check context.interactive first. This will block forever if nothing is on stdin.
export async function confirm(renderer: Renderer, question: string, defaultYes = false): Promise<boolean> {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? "[Y/n] " : "[y/N] ";
    const answer = await input.question(renderer.format(`${question} ${suffix}`, true));
    const normalized = answer.trim().toLowerCase();
    // A bare Enter takes the capitalised option in the prompt.
    if (!normalized) return defaultYes;
    // Only an explicit yes counts. Anything unrecognised is treated as no.
    return normalized === "y" || normalized === "yes";
  } finally {
    input.close();
  }
}
