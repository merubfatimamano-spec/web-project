import mongoose from "mongoose";

const rankingVersionSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },
    version: {
      type: Number,
      required: true,
      min: 1
    },
    publishedAt: {
      type: Date,
      required: true
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    source: {
      type: String,
      enum: ["publication", "appeal"],
      required: true
    },
    rankings: {
      type: [mongoose.Schema.Types.Mixed],
      required: true
    },
    overrides: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    }
  },
  { timestamps: true }
);

rankingVersionSchema.index({ event: 1, version: 1 }, { unique: true });

export default mongoose.model("RankingVersion", rankingVersionSchema);
