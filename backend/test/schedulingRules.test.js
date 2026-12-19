import test from "node:test";
import assert from "node:assert/strict";
import {
  getPeakSeatDemand,
  getScheduledSeatDemand,
  intervalsOverlap,
  validateScheduledSession
} from "../utils/schedulingRules.js";

const firstDate = "2026-06-01T00:00:00+05:00";

test("validates festival-day sessions at half-hour boundaries in PKT", () => {
  assert.equal(
    validateScheduledSession({
      firstDate,
      day: 2,
      startsAt: "2026-06-02T04:30:00.000Z",
      endsAt: "2026-06-02T06:00:00.000Z"
    }),
    null
  );
});

test("rejects sessions outside festival days or operating hours", () => {
  assert.match(
    validateScheduledSession({
      firstDate,
      day: 1,
      startsAt: "2026-06-01T03:30:00.000Z",
      endsAt: "2026-06-01T04:30:00.000Z"
    }),
    /09:00 and 18:00/
  );
  assert.match(
    validateScheduledSession({
      firstDate,
      day: 1,
      startsAt: "2026-06-04T04:00:00.000Z",
      endsAt: "2026-06-04T05:00:00.000Z"
    }),
    /selected festival day/
  );
});

test("computes seats and venue peak demand with back-to-back sessions", () => {
  assert.equal(getScheduledSeatDemand("Workshop", 8), 8);
  assert.equal(getScheduledSeatDemand("Competition", 8), 40);
  assert.equal(
    getPeakSeatDemand([
      { startsAt: "2026-06-01T04:00:00Z", endsAt: "2026-06-01T05:00:00Z", seats: 8 },
      { startsAt: "2026-06-01T05:00:00Z", endsAt: "2026-06-01T06:00:00Z", seats: 12 }
    ]),
    12
  );
});

test("interval overlap permits back-to-back sessions", () => {
  assert.equal(
    intervalsOverlap(
      "2026-06-01T04:00:00Z",
      "2026-06-01T05:00:00Z",
      "2026-06-01T05:00:00Z",
      "2026-06-01T06:00:00Z"
    ),
    false
  );
  assert.equal(
    intervalsOverlap(
      "2026-06-01T04:00:00Z",
      "2026-06-01T05:30:00Z",
      "2026-06-01T05:00:00Z",
      "2026-06-01T06:00:00Z"
    ),
    true
  );
});
