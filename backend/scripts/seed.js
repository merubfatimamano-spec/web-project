import mongoose from "mongoose";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import User from "../models/users.js";
import { getFestivalStart } from "../utils/festivalRules.js";

const requiredVariables = [
  "MONGO_URI",
  "SEED_ADMIN_EMAIL",
  "SEED_ADMIN_PASSWORD",
  "SEED_ORGANIZER_ONE_EMAIL",
  "SEED_ORGANIZER_ONE_PASSWORD",
  "SEED_ORGANIZER_TWO_EMAIL",
  "SEED_ORGANIZER_TWO_PASSWORD",
  "SEED_JUDGE_EMAIL",
  "SEED_JUDGE_PASSWORD",
  "SEED_JUDGE_TWO_EMAIL",
  "SEED_JUDGE_TWO_PASSWORD",
  "SEED_JUDGE_THREE_EMAIL",
  "SEED_JUDGE_THREE_PASSWORD",
  "SEED_PARTICIPANT_EMAIL",
  "SEED_PARTICIPANT_PASSWORD",
  "SEED_CONFIRM"
];

const missingVariables = requiredVariables.filter((name) => !process.env[name]);
if (missingVariables.length > 0) {
  throw new Error(`Missing required environment variables: ${missingVariables.join(", ")}`);
}
if (process.env.SEED_CONFIRM !== "I understand this updates the target database") {
  throw new Error("Set SEED_CONFIRM to the documented confirmation phrase before seeding.");
}

const seedEmails = [
  process.env.SEED_ADMIN_EMAIL,
  process.env.SEED_ORGANIZER_ONE_EMAIL,
  process.env.SEED_ORGANIZER_TWO_EMAIL,
  process.env.SEED_JUDGE_EMAIL,
  process.env.SEED_JUDGE_TWO_EMAIL,
  process.env.SEED_JUDGE_THREE_EMAIL,
  process.env.SEED_PARTICIPANT_EMAIL
].map((email) => email.trim().toLowerCase());
if (new Set(seedEmails).size !== seedEmails.length) {
  throw new Error("Seed account emails must be unique.");
}

const getDateInPakistan = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const futureDate = new Date(Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day) + 30
  ));
  return futureDate.toISOString().slice(0, 10);
};

const atPakistanTime = (date, time) => new Date(`${date}T${time}:00+05:00`);

const upsertUser = async ({
  name,
  email,
  password,
  role,
  university,
  academicDivision
}) => {
  const normalizedEmail = email.trim().toLowerCase();
  let user = await User.findOne({ email: normalizedEmail });
  if (!user) user = new User({ email: normalizedEmail });
  user.name = name;
  user.password = password;
  user.role = role;
  if (role === "participant") {
    user.university = university;
    user.academicDivision = academicDivision;
  }
  await user.save();
  return user;
};

const seed = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const [admin, organizerOne, organizerTwo] = await Promise.all([
    upsertUser({
      name: "Festival Administrator",
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
      role: "admin"
    }),
    upsertUser({
      name: "Organizer One",
      email: process.env.SEED_ORGANIZER_ONE_EMAIL,
      password: process.env.SEED_ORGANIZER_ONE_PASSWORD,
      role: "organizer"
    }),
    upsertUser({
      name: "Organizer Two",
      email: process.env.SEED_ORGANIZER_TWO_EMAIL,
      password: process.env.SEED_ORGANIZER_TWO_PASSWORD,
      role: "organizer"
    })
  ]);

  await Promise.all([
    upsertUser({
      name: "Judge One",
      email: process.env.SEED_JUDGE_EMAIL,
      password: process.env.SEED_JUDGE_PASSWORD,
      role: "judge"
    }),
    upsertUser({
      name: "Judge Two",
      email: process.env.SEED_JUDGE_TWO_EMAIL,
      password: process.env.SEED_JUDGE_TWO_PASSWORD,
      role: "judge"
    }),
    upsertUser({
      name: "Judge Three",
      email: process.env.SEED_JUDGE_THREE_EMAIL,
      password: process.env.SEED_JUDGE_THREE_PASSWORD,
      role: "judge"
    }),
    upsertUser({
      name: "Festival Participant",
      email: process.env.SEED_PARTICIPANT_EMAIL,
      password: process.env.SEED_PARTICIPANT_PASSWORD,
      role: "participant",
      university: process.env.SEED_PARTICIPANT_UNIVERSITY || "Demo University",
      academicDivision: "A"
    })
  ]);

  const firstDateString = process.env.SEED_FIRST_DATE || getDateInPakistan();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDateString)) {
    throw new Error("SEED_FIRST_DATE must use YYYY-MM-DD.");
  }
  const firstDate = atPakistanTime(firstDateString, "00:00");
  const formattedDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(firstDate);
  if (
    Number.isNaN(firstDate.getTime()) ||
    formattedDate !== firstDateString ||
    getFestivalStart(firstDate).getTime() !== firstDate.getTime()
  ) {
    throw new Error("SEED_FIRST_DATE must be a valid Pakistan calendar date.");
  }

  const festivalClock = new Date(firstDate.getTime() - 7 * 24 * 60 * 60 * 1000);
  const existingFestivals = await Festival.countDocuments();
  if (existingFestivals > 1) {
    throw new Error("Seed expects no more than one festival record.");
  }
  await Festival.findOneAndUpdate(
    {},
    {
      title: "University Technology Festival",
      firstDate,
      festivalClock,
      datesLocked: true,
      isConfigured: true,
      configuredBy: admin._id
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  // Registration windows are placed relative to the stored clock. Every window
  // closes before the first festival day (as the festival rules require), so the
  // seed covers Closed, Open and Upcoming events while the clock stays seven days
  // before the festival. Offsets are in hours from the clock.
  const H = 60 * 60 * 1000;
  const at = (offsetHours) => new Date(festivalClock.getTime() + offsetHours * H);
  const eventSeeds = [
    // Organizer One workshops: at most two windows overlap at any instant.
    { eventCode: "AI101", title: "Applied AI Workshop", format: "Workshop", organizer: organizerOne._id, from: -144, to: -96, capacity: 20, fee: 500 },
    { eventCode: "ROBO1", title: "Robotics Lab", format: "Workshop", organizer: organizerOne._id, from: -24, to: 72, capacity: 18, fee: 700 },
    { eventCode: "CLOUD1", title: "Cloud Fundamentals Workshop", format: "Workshop", organizer: organizerOne._id, from: 24, to: 96, capacity: 16, fee: 450 },
    // Organizer Two workshops
    { eventCode: "UX101", title: "Product Design Workshop", format: "Workshop", organizer: organizerTwo._id, from: -48, to: 48, capacity: 16, fee: 300 },
    { eventCode: "WEB101", title: "Modern Web Workshop", format: "Workshop", organizer: organizerTwo._id, from: 72, to: 120, capacity: 14, fee: 0 },
    // Competitions
    { eventCode: "HACK1", title: "Campus Hackathon", format: "Competition", organizer: organizerOne._id, from: -36, to: 60, capacity: 12, fee: 1000 },
    { eventCode: "CYBER", title: "Cybersecurity Challenge", format: "Competition", organizer: organizerOne._id, from: -120, to: -72, capacity: 10, fee: 800 },
    { eventCode: "DATA1", title: "Data Science Cup", format: "Competition", organizer: organizerTwo._id, from: -12, to: 84, capacity: 14, fee: 600 },
    { eventCode: "PITCH1", title: "Innovation Pitch", format: "Competition", organizer: organizerTwo._id, from: 36, to: 108, capacity: 10, fee: 400 }
  ];

  for (const seedEvent of eventSeeds) {
    const { from, to, ...event } = seedEvent;
    await Event.findOneAndUpdate(
      { eventCode: event.eventCode },
      {
        ...event,
        description: `${event.title} at the University Technology Festival.`,
        openingTime: at(from),
        closingTime: at(to),
        isPublished: true
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }

  console.log("Seed complete: admin, two organizers, three judges, one participant, nine published events (Closed, Open and Upcoming) and a clock seven days before the festival. Events are left unscheduled.");
};

seed()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
