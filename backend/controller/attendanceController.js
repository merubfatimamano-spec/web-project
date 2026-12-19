import {
  AttendanceError,
  getEventAttendance,
  openEventAttendance,
  recordAttendance
} from "../services/attendanceService.js";

const respondWithError = (res, error, fallbackMessage) =>
  res.status(error instanceof AttendanceError ? error.status : 500).json({
    message: error.message || fallbackMessage
  });

export const openAttendance = async (req, res) => {
  try {
    const result = await openEventAttendance({
      eventId: req.params.eventId,
      user: req.user
    });
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed ? "Attendance is already open." : "Attendance opened.",
      attendance: result.attendance
    });
  } catch (error) {
    respondWithError(res, error, "Failed to open attendance.");
  }
};

export const saveAttendance = async (req, res) => {
  try {
    const result = await recordAttendance({
      eventId: req.params.eventId,
      user: req.user,
      decisions: req.body.decisions,
      finalize: req.body.finalize === true
    });
    res.status(200).json({
      message: result.replayed ? "Attendance is already final." : "Attendance saved.",
      attendance: result.attendance
    });
  } catch (error) {
    respondWithError(res, error, "Failed to save attendance.");
  }
};

export const readAttendance = async (req, res) => {
  try {
    res.status(200).json({
      attendance: await getEventAttendance({
        eventId: req.params.eventId,
        user: req.user
      })
    });
  } catch (error) {
    respondWithError(res, error, "Failed to load attendance.");
  }
};
