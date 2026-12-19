import { getPakistanDate } from "./festivalRules.js";

const PAKISTAN_OFFSET_MS = 5 * 60 * 60 * 1000;

const addDays = (dateText, days) => {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const getPakistanParts = (value) => {
  const shifted = new Date(value.getTime() + PAKISTAN_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    millisecond: shifted.getUTCMilliseconds()
  };
};

export const intervalsOverlap = (leftStart, leftEnd, rightStart, rightEnd) =>
  new Date(leftStart) < new Date(rightEnd) &&
  new Date(rightStart) < new Date(leftEnd);

export const getScheduledSeatDemand = (format, capacity) => {
  if (!Number.isInteger(capacity) || capacity < 1) return null;
  if (format === "Workshop") return capacity;
  if (format === "Competition") return capacity * 5;
  return null;
};

export const validateScheduledSession = ({
  firstDate,
  day,
  startsAt,
  endsAt
}) => {
  if (!Number.isInteger(day) || day < 1 || day > 3) {
    return "Festival day must be 1, 2 or 3.";
  }

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end <= start
  ) {
    return "Session end must be later than its start.";
  }

  const startParts = getPakistanParts(start);
  const endParts = getPakistanParts(end);
  const expectedDate = addDays(getPakistanDate(new Date(firstDate)), day - 1);
  const validMinute = (minute) => minute === 0 || minute === 30;

  if (
    startParts.date !== expectedDate ||
    endParts.date !== expectedDate
  ) {
    return "Session must be on its selected festival day in Pakistan time.";
  }
  if (
    startParts.second !== 0 ||
    startParts.millisecond !== 0 ||
    endParts.second !== 0 ||
    endParts.millisecond !== 0 ||
    !validMinute(startParts.minute) ||
    !validMinute(endParts.minute)
  ) {
    return "Sessions must start and end on the hour or half-hour.";
  }
  if (
    startParts.hour < 9 ||
    endParts.hour > 18 ||
    (endParts.hour === 18 && endParts.minute !== 0)
  ) {
    return "Sessions must be scheduled between 09:00 and 18:00 Pakistan time.";
  }

  return null;
};

export const getPeakSeatDemand = (sessions) => {
  const changes = [];
  for (const session of sessions) {
    changes.push(
      { at: new Date(session.startsAt).getTime(), seats: session.seats, delta: 1 },
      { at: new Date(session.endsAt).getTime(), seats: session.seats, delta: -1 }
    );
  }
  changes.sort((left, right) => left.at - right.at || left.delta - right.delta);

  let concurrentSeats = 0;
  let peakSeats = 0;
  for (const change of changes) {
    concurrentSeats += change.delta * change.seats;
    peakSeats = Math.max(peakSeats, concurrentSeats);
  }
  return peakSeats;
};

export const getFestivalDayDate = (firstDate, day) =>
  addDays(getPakistanDate(new Date(firstDate)), day - 1);

