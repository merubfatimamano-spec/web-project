import mongoose from "mongoose";

const invoiceSchema = new mongoose.Schema(
  {
    entry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      required: true,
      unique: true
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },
    originalFee: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger
    },
    discountAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger
    },
    amountDue: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger
    },
    confirmedAt: {
      type: Date,
      required: true
    },
    verifiedAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger
    },
    outstandingBalance: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger
    },
    refundEntitlement: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger
    },
    refundsPaid: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger
    },
    refundBasis: {
      type: String,
      enum: ["none", "voluntary", "organizer", "cancellation"],
      default: "none"
    },
    status: {
      type: String,
      enum: ["unpaid", "pending", "settled", "voided"],
      required: true,
      default: "unpaid"
    },
    voidedAt: {
      type: Date,
      default: null
    },
    voidReason: {
      type: String,
      trim: true,
      default: ""
    }
  },
  { timestamps: true }
);

invoiceSchema.index({ event: 1, entry: 1 });

const Invoice = mongoose.model("Invoice", invoiceSchema);

export default Invoice;
