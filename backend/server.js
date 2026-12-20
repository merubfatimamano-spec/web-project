import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import financeRoutes from "./routes/financeRoutes.js";
import { backfillConfirmedInvoices } from "./services/financeService.js";

import connectDB from "./config/db.js";
import User from "./models/users.js";
import { isValidEmail } from "./utils/validation.js";

import authRoutes from "./routes/authroutes.js";
import userRoutes from "./routes/userRoutes.js";
import festivalRoutes from "./routes/festivalRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import registrationRoutes from "./routes/registrationRoutes.js";
import judgeRoutes from "./routes/judgeRoutes.js";
import homeRoutes from "./routes/homeRoutes.js";
import venueRoutes from "./routes/venueRoutes.js";
import competitionRoutes from "./routes/competitionRoutes.js";
import auditRoutes from "./routes/auditRoutes.js";
import idempotency from "./middleware/idempotency.js";

dotenv.config();

const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (
      !origin ||
      (process.env.NODE_ENV !== "production" && allowedOrigins.length === 0) ||
      allowedOrigins.includes(origin)
    ) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin is not allowed by CORS."));
  }
}));
app.use(express.json());
app.use("/api", (req, res, next) =>
  req.path.startsWith("/auth") ? next() : idempotency(req, res, next)
);

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/festival", festivalRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/registrations", registrationRoutes);
app.use("/api/judge", judgeRoutes);
app.use("/api/home", homeRoutes);
app.use("/api/venues", venueRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/competitions", competitionRoutes);
app.use("/api/audit", auditRoutes);

// Home Route
app.get("/", (req, res) => {
  res.send("University Technology Festival API is running");
});

// Start Server
const PORT = process.env.PORT || 5000;

const getBootstrapAccounts = () => {
  const accounts = [
    {
      name: "Festival Administrator",
      email: process.env.ADMIN_EMAIL?.trim().toLowerCase(),
      password: process.env.ADMIN_PASSWORD,
      role: "admin"
    },
    {
      name: "Festival Organizer",
      email: process.env.ORGANIZER_EMAIL?.trim().toLowerCase(),
      password: process.env.ORGANIZER_PASSWORD,
      role: "organizer"
    }
  ];

  for (const account of accounts) {
    if (
      !isValidEmail(account.email) ||
      typeof account.password !== "string" ||
      account.password.length < 6
    ) {
      throw new Error(`A valid email and password are required for the ${account.role} account.`);
    }
  }

  if (accounts[0].email === accounts[1].email) {
    throw new Error("Admin and organizer accounts must use different email addresses.");
  }

  return accounts;
};

const ensureBootstrapAccounts = async () => {
  for (const account of getBootstrapAccounts()) {
    let user = await User.findOne({ email: account.email });

    if (user) {
      if (user.role !== account.role) {
        throw new Error(`Configured ${account.role} email is already assigned to another role.`);
      }

      if (!(await user.comparePassword(account.password))) {
        console.warn(
          `Existing ${account.role} account was not changed; its stored password differs from the configured environment.`
        );
      } else {
        console.log(`Existing ${account.role} account verified; leaving it unchanged.`);
      }
      continue;
    }

    try {
      await User.create({
        name: account.name,
        email: account.email,
        password: account.password,
        role: account.role
      });
      console.log(`Created ${account.role} account in MongoDB.`);
    } catch (error) {
      if (error.code !== 11000) throw error;

      user = await User.findOne({ email: account.email });
      if (!user || user.role !== account.role) {
        throw new Error(`Unable to safely create the ${account.role} account.`);
      }
      if (!(await user.comparePassword(account.password))) {
        console.warn(
          `Existing ${account.role} account was not changed; its stored password differs from the configured environment.`
        );
      }
    }
  }
};

const listen = (port) => new Promise((resolve, reject) => {
  const server = app.listen(port);
  server.once("listening", () => resolve(server));
  server.once("error", reject);
});

const startServer = async () => {
  try {
    if (
      process.env.NODE_ENV === "production" &&
      allowedOrigins.length === 0
    ) {
      throw new Error("CORS_ORIGIN must be configured in production.");
    }

    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is not configured.");
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    await connectDB();
    await ensureBootstrapAccounts();
    const invoiceBackfill = await backfillConfirmedInvoices();
    if (invoiceBackfill.created > 0) {
      console.log(`Created ${invoiceBackfill.created} invoices for existing confirmed entries.`);
    }
    await listen(PORT);
    console.log(`Server running on port ${PORT}`);
  } catch (error) {
    const message = error.code === "EADDRINUSE"
      ? `Port ${PORT} is already in use.`
      : error.message;
    console.error("Server failed to start:", message);
    await mongoose.disconnect();
    process.exitCode = 1;
  }
};

export default app;

if (process.env.NODE_ENV !== "test") {
  startServer();
}