import { createHash, randomBytes } from "node:crypto";

export function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function shortHash(value: string | Buffer, length = 8): string {
  return sha256(value).slice(0, length);
}

export function randomToken(bytes = 16): string {
  return randomBytes(bytes).toString("hex");
}
