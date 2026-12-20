import mongoose from "mongoose";

const invitationSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    recipientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    festivalAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "revoked", "expired"],
      default: "pending",
      required: true
    },
    resolvedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

// One outstanding invitation per recipient for each competition,
// regardless of which team sent it.
invitationSchema.index(
  { event: 1, recipient: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" }
  }
);
invitationSchema.index({ recipient: 1, status: 1, createdAt: -1 });
invitationSchema.index({ sender: 1, status: 1, createdAt: -1 });

const Invitation = mongoose.model("Invitation", invitationSchema);

export default Invitation;
