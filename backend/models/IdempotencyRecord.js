import mongoose from "mongoose";

// One record per (caller, Idempotency-Key). The unique index is what makes two
// simultaneous retries of the same request collapse into a single execution.
const idempotencyRecordSchema = new mongoose.Schema(
  {
    scope: { type: String, required: true },
    key: { type: String, required: true },
    fingerprint: { type: String, required: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    state: { type: String, enum: ["processing", "completed"], default: "processing" },
    statusCode: { type: Number, default: null },
    responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

idempotencyRecordSchema.index({ scope: 1, key: 1 }, { unique: true });
// Keys are kept for 7 days, which is far longer than any realistic retry window.
idempotencyRecordSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

export default mongoose.model("IdempotencyRecord", idempotencyRecordSchema);
