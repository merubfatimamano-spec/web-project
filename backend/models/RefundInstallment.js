import mongoose from "mongoose";

const refundInstallmentSchema = new mongoose.Schema(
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
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger
    },
    transactionId: {
      type: String,
      required: true,
      trim: true
    },
    transactionKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    festivalAt: {
      type: Date,
      required: true
    }
  },
  { timestamps: true }
);

refundInstallmentSchema.index({ invoice: 1, festivalAt: 1 });

const RefundInstallment = mongoose.model(
  "RefundInstallment",
  refundInstallmentSchema
);

export default RefundInstallment;
