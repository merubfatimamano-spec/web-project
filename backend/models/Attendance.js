import mongoose from "mongoose";

const attendanceMemberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    present: {
      type: Boolean,
      default: null
    }
  },
  { _id: false }
);

const attendanceEntrySchema = new mongoose.Schema(
  {
    entry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      required: true
    },
    captain: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    teamName: {
      type: String,
      default: ""
    },
    members: {
      type: [attendanceMemberSchema],
      required: true
    }
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      unique: true
    },
    openedAt: {
      type: Date,
      required: true
    },
    scheduleSnapshot: {
      day: { type: Number, required: true },
      venueCode: { type: String, required: true },
      venueName: { type: String, required: true },
      startsAt: { type: Date, required: true },
      endsAt: { type: Date, required: true }
    },
    entries: {
      type: [attendanceEntrySchema],
      required: true
    },
    finalizedAt: {
      type: Date,
      default: null
    },
    finalizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    }
  },
  { timestamps: true }
);

attendanceSchema.index({ event: 1, finalizedAt: 1 });

const Attendance = mongoose.model("Attendance", attendanceSchema);

export default Attendance;
