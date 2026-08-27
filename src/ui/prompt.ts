import { createInterface } from "node:readline/promises";
import process from "node:process";
import type { Renderer } from "./renderer.js";

export async function confirm(renderer: Renderer, question: string, defaultYes = false): Promise<boolean> {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? "[Y/n] " : "[y/N] ";
    const answer = await input.question(renderer.format(`${question} ${suffix}`, true));
    const normalized = answer.trim().toLowerCase();
    if (!normalized) return defaultYes;
    return normalized === "y" || normalized === "yes";
  } finally {
    input.close();
  }
}
