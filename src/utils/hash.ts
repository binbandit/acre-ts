import { createHash, randomBytes } from "node:crypto";

export function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function shortHash(value: string | Buffer, length = 10): string {
  return sha256(value).slice(0, length);
}

export function randomId(bytes = 12): string {
  return randomBytes(bytes).toString("hex");
}
