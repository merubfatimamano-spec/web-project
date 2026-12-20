import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFingerprint,
  isValidIdempotencyKey,
  stableStringify
} from "../utils/idempotency.js";

test("stable stringify ignores key order", () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
});

test("same operation gives the same fingerprint", () => {
  const first = buildFingerprint({ method: "post", path: "/api/x", body: { a: 1, b: 2 } });
  const second = buildFingerprint({ method: "POST", path: "/api/x", body: { b: 2, a: 1 } });
  assert.equal(first, second);
});

test("a different path, method or body changes the fingerprint", () => {
  const base = buildFingerprint({ method: "POST", path: "/api/x", body: { a: 1 } });
  assert.notEqual(base, buildFingerprint({ method: "POST", path: "/api/y", body: { a: 1 } }));
  assert.notEqual(base, buildFingerprint({ method: "PUT", path: "/api/x", body: { a: 1 } }));
  assert.notEqual(base, buildFingerprint({ method: "POST", path: "/api/x", body: { a: 2 } }));
});

test("idempotency key format is validated", () => {
  assert.equal(isValidIdempotencyKey("3f2c9a1e-8b7d-4c11-9a2e-0d5f6b7a8c90"), true);
  assert.equal(isValidIdempotencyKey("short"), false);
  assert.equal(isValidIdempotencyKey("has space in it"), false);
  assert.equal(isValidIdempotencyKey(undefined), false);
});
