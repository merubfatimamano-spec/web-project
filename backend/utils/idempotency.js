import crypto from "node:crypto";

export const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Stable JSON: object keys are sorted so that the same body always hashes the same.
export const stableStringify = (value) => {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(",")}}`;
};

export const buildFingerprint = ({ method, path, body }) =>
  crypto
    .createHash("sha256")
    .update(`${method.toUpperCase()} ${path}\n${stableStringify(body ?? {})}`)
    .digest("hex");

export const isValidIdempotencyKey = (key) =>
  typeof key === "string" && /^[A-Za-z0-9._:-]{8,128}$/.test(key);
