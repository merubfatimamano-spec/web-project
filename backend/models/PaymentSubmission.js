import mongoose from "mongoose";

const paymentSubmissionSchema = new mongoose.Schema(
  {
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Invoice",
      required: true
    },
    entry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      required: true
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger
    },
    reference: {
      type: String,
      required: true,
      trim: true
    },
    referenceKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true
    },
    status: {
      type: String,
      enum: ["pending", "verified", "rejected", "voided"],
      required: true,
      default: "pending"
    },
    statusBeforeCancellation: {
      type: String,
      enum: ["pending", "verified", "rejected", "voided", null],
      default: null
    },
    submittedAt: {
      type: Date,
      required: true
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: ""
    }
  },
  { timestamps: true }
);

paymentSubmissionSchema.index(
  { invoice: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" }
  }
);
paymentSubmissionSchema.index({ entry: 1, submittedAt: 1 });

const PaymentSubmission = mongoose.model(
  "PaymentSubmission",
  paymentSubmissionSchema
);

export default PaymentSubmission;
