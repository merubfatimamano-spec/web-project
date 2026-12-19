
import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    eventCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      immutable: true,
      match: /^[A-Z0-9]+$/
    },

    title: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      required: true,
      trim: true
    },

    format: {
      type: String,
      enum: ["Workshop", "Competition"],
      required: true
    },

    capacity: {
      type: Number,
      required: true,
      min: 1,
      max: 22,
      validate: Number.isInteger
    },

    fee: {
      type: Number,
      required: true,
      min: 0,
      max: 5000,
      validate: Number.isInteger
    },

    openingTime: {
      type: Date,
      required: true
    },

    closingTime: {
      type: Date,
      required: true,
      validate: {
        validator: function (value) {
          return !this.openingTime || value > this.openingTime;
        },
        message: "Closing time must be after opening time"
      }
    },

    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    isPublished: {
      type: Boolean,
      default: false
    },
    schedule: {
      day: {
        type: Number,
        min: 1,
        max: 3,
        default: null
      },
      venue: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Venue",
        default: null
      },
      startsAt: {
        type: Date,
        default: null
      },
      endsAt: {
        type: Date,
        default: null
      },
      judges: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }]
    },
    scheduleVersion: {
      type: Number,
      default: 0,
      min: 0
    },
    evaluationRevision: {
      type: Number,
      default: 0,
      min: 0
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    attendanceOpenedAt: {
      type: Date,
      default: null
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: ""
    },
    queueRevision: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true }
);

eventSchema.index({ organizer: 1, format: 1, isPublished: 1 });
eventSchema.index({ openingTime: 1, closingTime: 1 });
eventSchema.index({ "schedule.venue": 1, "schedule.startsAt": 1, "schedule.endsAt": 1 });

const Event = mongoose.model("Event", eventSchema);

export default Event;
