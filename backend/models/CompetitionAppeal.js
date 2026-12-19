import mongoose from "mongoose";

const decisionSchema = new mongoose.Schema(
  {
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    festivalAt: { type: Date, required: true },
    rankingVersion: { type: Number, required: true },
    decision: { type: String, enum: ["accepted", "rejected"], required: true },
    reason: { type: String, required: true, trim: true },
    certifiedScore: { type: Number, min: 0, max: 100, validate: Number.isInteger, default: null }
  },
  { _id: false }
);

const competitionAppealSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    entry: { type: mongoose.Schema.Types.ObjectId, ref: "Registration", required: true },
    captain: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    criterion: {
      type: String,
      enum: ["design", "execution", "impact"],
      required: true
    },
    grounds: { type: String, required: true, trim: true },
    openedAt: { type: Date, required: true },
    initialRankingVersion: { type: Number, required: true },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      required: true,
      default: "pending"
    },
    decisions: { type: [decisionSchema], default: [] }
  },
  { timestamps: true }
);

competitionAppealSchema.index({ event: 1, entry: 1 }, { unique: true });
competitionAppealSchema.index({ event: 1, status: 1, openedAt: 1 });

export default mongoose.model("CompetitionAppeal", competitionAppealSchema);
