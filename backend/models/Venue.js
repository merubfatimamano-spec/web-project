import mongoose from "mongoose";

const venueSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9]+$/
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    nameKey: {
      type: String,
      required: true,
      unique: true
    },
    seatCapacity: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger
    },
    bookingRevision: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true }
);

venueSchema.index({ code: 1 }, { unique: true });

venueSchema.pre("validate", function () {
  if (this.name) this.nameKey = this.name.trim().toLowerCase();
});

const Venue = mongoose.model("Venue", venueSchema);

export default Venue;
