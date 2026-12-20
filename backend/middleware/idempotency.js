import jwt from "jsonwebtoken";
import IdempotencyRecord from "../models/IdempotencyRecord.js";
import {
  MUTATING_METHODS,
  buildFingerprint,
  isValidIdempotencyKey
} from "../utils/idempotency.js";

const getScope = (req) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return "anonymous";
  try {
    return `user:${jwt.verify(token, process.env.JWT_SECRET).id}`;
  } catch {
    return "anonymous";
  }
};

/**
 * Makes mutating requests safe to retry. A client sends an `Idempotency-Key`
 * header. The first request with that key runs normally and its response is
 * stored. An identical retry (for example after a lost response) receives the
 * stored response and does not run again, so no financial, allocation or
 * notification effect is repeated. Reusing a key for a different operation is
 * rejected with 409.
 */
export default async function idempotency(req, res, next) {
  const key = req.headers["idempotency-key"];
  if (!key || !MUTATING_METHODS.has(req.method)) return next();

  if (!isValidIdempotencyKey(key)) {
    return res.status(400).json({
      message: "Idempotency-Key must be 8 to 128 letters, digits, dots, dashes, colons or underscores."
    });
  }

  const scope = getScope(req);
  const path = req.originalUrl.split("?")[0];
  const fingerprint = buildFingerprint({ method: req.method, path, body: req.body });

  try {
    let record;
    try {
      record = await IdempotencyRecord.create({
        scope,
        key,
        fingerprint,
        method: req.method,
        path
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const existing = await IdempotencyRecord.findOne({ scope, key });
      if (!existing) return next();
      if (existing.fingerprint !== fingerprint) {
        return res.status(409).json({
          message: "This Idempotency-Key was already used for a different operation."
        });
      }
      if (existing.state !== "completed") {
        res.set("Retry-After", "1");
        return res.status(409).json({
          message: "The original request is still being processed. Retry shortly."
        });
      }
      res.set("Idempotency-Replayed", "true");
      return res.status(existing.statusCode).json(existing.responseBody);
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const statusCode = res.statusCode;
      // Server failures are not recorded, so the client can safely try again.
      const save = statusCode >= 500
        ? IdempotencyRecord.deleteOne({ _id: record._id })
        : IdempotencyRecord.updateOne(
            { _id: record._id },
            {
              $set: {
                state: "completed",
                statusCode,
                responseBody: JSON.parse(JSON.stringify(body ?? null)),
                completedAt: new Date()
              }
            }
          );
      save.catch((error) => console.error("Idempotency save failed:", error.message));
      return originalJson(body);
    };
    res.on("close", () => {
      if (!res.writableFinished) {
        IdempotencyRecord.deleteOne({ _id: record._id, state: "processing" }).catch(() => {});
      }
    });
    return next();
  } catch (error) {
    return res.status(500).json({ message: "Could not process the Idempotency-Key." });
  }
}
