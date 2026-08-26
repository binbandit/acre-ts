import { createHash, randomBytes } from "node:crypto";
export function sha256(value) {
    return createHash("sha256").update(value).digest("hex");
}
export function shortHash(value, length = 8) {
    return sha256(value).slice(0, length);
}
export function randomToken(bytes = 16) {
    return randomBytes(bytes).toString("hex");
}
//# sourceMappingURL=hash.js.map