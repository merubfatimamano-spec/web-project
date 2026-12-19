export const scoreCriteria = ["design", "execution", "impact"];

export const validateScore = (score) =>
  Number.isInteger(score) && score >= 0 && score <= 100;

export const roundScoreForDisplay = (score) =>
  Math.floor((score + Number.EPSILON) * 100 + 0.5) / 100;

export const assessTeamEligibility = (attendanceEntry) => {
  const uniqueMembers = new Map(
    attendanceEntry.members.map((member) => [String(member.user), member])
  );
  const captain = uniqueMembers.get(String(attendanceEntry.captain));
  const present = [...uniqueMembers.values()].filter((member) => member.present === true);
  const required = Math.ceil(uniqueMembers.size * 0.75);
  const reasons = [];

  if (!captain || captain.present !== true) reasons.push("The captain was absent.");
  if (present.length < required) {
    reasons.push(`At least ${required} of ${uniqueMembers.size} submitted members had to be present.`);
  }
  return {
    eligible: reasons.length === 0,
    reasons,
    presentCount: present.length,
    rosterCount: uniqueMembers.size,
    requiredPresent: required
  };
};

export const calculateRankings = (teams, overrides = []) => {
  const overrideMap = new Map(
    overrides.map((item) => [`${item.entryId}:${item.criterion}`, item.score])
  );
  const ranked = teams.map((team) => {
    const averages = {};
    const averageNumerators = {};
    for (const criterion of scoreCriteria) {
      const scores = team.scores.map((submission) => submission[criterion]);
      const override = overrideMap.get(`${team.entryId}:${criterion}`);
      averageNumerators[criterion] = override === undefined
        ? scores.reduce((sum, score) => sum + score, 0)
        : override * 3;
      averages[criterion] = averageNumerators[criterion] / 3;
    }
    const totalNumerator =
      35 * averageNumerators.design +
      20 * averageNumerators.execution +
      45 * averageNumerators.impact;
    return {
      ...team,
      ...averages,
      designNumerator: averageNumerators.design,
      totalNumerator,
      total: totalNumerator / 300
    };
  });

  ranked.sort((left, right) =>
    right.totalNumerator - left.totalNumerator ||
    right.designNumerator - left.designNumerator ||
    new Date(left.submittedAt) - new Date(right.submittedAt) ||
    String(left.entryId).localeCompare(String(right.entryId))
  );
  return ranked.map((team, index) => ({
    entryId: team.entryId,
    teamName: team.teamName,
    captain: team.captain,
    members: team.members,
    scores: {
      design: roundScoreForDisplay(team.design),
      execution: roundScoreForDisplay(team.execution),
      impact: roundScoreForDisplay(team.impact)
    },
    unrounded: {
      design: team.design,
      execution: team.execution,
      impact: team.impact,
      total: team.total
    },
    total: roundScoreForDisplay(team.total),
    rank: index + 1
  }));
};
