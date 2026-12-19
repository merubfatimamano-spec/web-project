
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true,
      minlength: 6
    },

    role: {
      type: String,
      enum: ["participant", "organizer", "admin", "judge"],
      default: "participant"
    },

    university: {
      type: String,
      trim: true,
      required: function () {
        return this.role === "participant";
      }
    },

    academicDivision: {
      type: String,
      enum: ["A", "B", "C"],
      required: function () {
        return this.role === "participant";
      }
    },

    registrationRevision: {
      type: Number,
      default: 0,
      min: 0
    },

    publicationRevision: {
      type: Number,
      default: 0,
      min: 0
    },

    scheduleRevision: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true }
);

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = async function (password) {
  return bcrypt.compare(password, this.password);
};

const User = mongoose.model("User", userSchema);

export default User;
