import mongoose from "mongoose";

const scoreFields = {
  design: { type: Number, min: 0, max: 100, validate: Number.isInteger },
  execution: { type: Number, min: 0, max: 100, validate: Number.isInteger },
  impact: { type: Number, min: 0, max: 100, validate: Number.isInteger }
};

const submissionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, min: 1 },
    requestId: { type: String, required: true, trim: true },
    ...scoreFields,
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    festivalAt: { type: Date, required: true }
  },
  { _id: false }
);

const competitionEvaluationSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },
    entry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      required: true
    },
    judge: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    draft: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    draftUpdatedAt: {
      type: Date,
      default: null
    },
    submissions: {
      type: [submissionSchema],
      default: []
    }
  },
  { timestamps: true }
);

competitionEvaluationSchema.index(
  { event: 1, entry: 1, judge: 1 },
  { unique: true }
);

export default mongoose.model("CompetitionEvaluation", competitionEvaluationSchema);
