const DIVISION_RANK = {
  A: 0,
  C: 1,
  B: 2
};

const compareText = (left, right) =>
  left === right ? 0 : left < right ? -1 : 1;

export const getDivisionRank = (division) => {
  const rank = DIVISION_RANK[division];
  if (rank === undefined) {
    throw new Error("Academic division must be A, C or B.");
  }
  return rank;
};

export const compareWaitingEntries = (left, right) =>
  left.divisionRank - right.divisionRank ||
  new Date(left.submittedAt) - new Date(right.submittedAt) ||
  compareText(String(left._id), String(right._id));

export const compareEventsForPromotion = (left, right) =>
  new Date(right.closingTime) - new Date(left.closingTime) ||
  compareText(left.eventCode, right.eventCode);

export const canConfirmEntry = (memberIds, confirmedCounts, allowance = 4) =>
  memberIds.every((memberId) => (confirmedCounts.get(String(memberId)) || 0) < allowance);

export const getEntryDecision = ({
  occupancy,
  capacity,
  memberIds,
  confirmedCounts,
  hasScheduleConflict = false,
  allowance = 4
}) => {
  const confirmed =
    occupancy < capacity &&
    !hasScheduleConflict &&
    canConfirmEntry(memberIds, confirmedCounts, allowance);

  return { status: confirmed ? "confirmed" : "waiting", confirmed };
};

// A valid claim must be allowed to wait even when it cannot be confirmed yet.
export const getEntryDecision = ({
  occupancy,
  capacity,
  memberIds,
  confirmedCounts,
  hasScheduleConflict = false,
  allowance = 4
}) => {
  const canConfirm =
    occupancy < capacity &&
    !hasScheduleConflict &&
    canConfirmEntry(memberIds, confirmedCounts, allowance);

  return {
    status: canConfirm ? "confirmed" : "waiting",
    confirmed: canConfirm
  };
};
